// Recipe generation with macros + trending recipe matching
//
// Steps:
//  1. (Optional) Search Brave for this week's viral recipes
//  2. Pass ingredients + trending context + family dietary setup to Claude
//  3. Return 5 recipes with full macros and trending badges

import Anthropic from '@anthropic-ai/sdk';

// Search for trending/viral recipes using Brave Search API
// Requires BRAVE_API_KEY env var — if absent, Claude uses its own knowledge of popular recipes
async function fetchTrendingRecipes() {
  if (!process.env.BRAVE_API_KEY) return null;

  try {
    const queries = [
      'viral TikTok recipe this week easy dinner',
      'trending food recipe 2025 quick',
    ];
    const query = encodeURIComponent(queries[Math.floor(Math.random() * queries.length)]);

    const res = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${query}&count=6&freshness=pw`,
      {
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip',
          'X-Subscription-Token': process.env.BRAVE_API_KEY,
        },
      }
    );

    if (!res.ok) return null;

    const data = await res.json();
    const results = (data.web?.results || []).slice(0, 6);

    return results.map(r => `"${r.title}" — ${r.description || ''}`.slice(0, 120)).join('\n');
  } catch (e) {
    console.error('Brave search error:', e.message);
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set' });
  }

  const { ingredients = [] } = req.body;

  if (ingredients.length === 0) {
    return res.status(400).json({ error: 'No ingredients provided. Scan your fridge first!' });
  }

  // Build ingredient summary
  const ingredientList = ingredients
    .map(i => `${i.name} (${i.quantity})`)
    .join(', ');

  // Fetch trending recipes in parallel
  const trendingText = await fetchTrendingRecipes();
  const hasTrendingData = !!trendingText;

  const trendingSection = hasTrendingData
    ? `\n\nCurrently trending/viral recipes online this week:\n${trendingText}\n\nIf any of these trending recipes can be made (even partially) with the ingredients above, include them and set trending: true and trendSource to the platform (e.g. "TikTok", "Instagram").`
    : `\n\nAlso try to include 1-2 recipes that are currently popular or viral on social media (TikTok, Instagram reels, food blogs). Mark them trending: true, trendSource: "TikTok" or similar.`;

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4000,
      messages: [
        {
          role: 'user',
          content: `You are a family chef assistant helping a household with these members:
- Wife: VEGETARIAN (no meat, no fish, no poultry at all)
- Husband (Chris): eats everything including meat
- 2-year-old toddler: eats meat, needs toddler-safe food (no honey, no whole nuts, not very spicy, soft textures where needed)

The goal: healthy, tasty, family-friendly meals. Vegetarian dishes should genuinely satisfy everyone, not just be a side dish. Meat dishes should be hearty and satisfying.

Available ingredients at home:
${ingredientList}
${trendingSection}

Generate exactly 5 recipe suggestions. Mix of: 2 vegetarian, 2 meat-based, 1 flexible (easy to make both ways).

Return ONLY a valid JSON array. No markdown, no text before or after. Each recipe object must have ALL these fields:

{
  "id": "recipe_1",                          // unique string
  "title": "Creamy Tomato Pasta",            // recipe name
  "emoji": "🍝",                             // single relevant emoji
  "description": "...",                      // 1-2 sentence enticing description
  "trending": false,                         // true if matches a current viral recipe
  "trendSource": null,                       // "TikTok" / "Instagram" / null
  "tags": ["vegetarian"],                    // array — use any of: vegetarian, meat, toddler-friendly, quick, one-pot, meal-prep
  "servings": 4,
  "prepTime": "25 minutes",
  "macros": {
    "calories": 450,                         // per serving
    "protein": 18,                           // grams per serving
    "carbs": 52,                             // grams per serving
    "fat": 14,                               // grams per serving
    "fiber": 6                               // grams per serving
  },
  "ingredientsNeeded": [
    { "name": "pasta", "amount": "400g", "inPantry": true },
    { "name": "heavy cream", "amount": "200ml", "inPantry": false }
  ],
  "steps": [
    "Boil a large pot of salted water and cook pasta until al dente.",
    "Meanwhile, sauté garlic in olive oil over medium heat for 1 minute.",
    "Add canned tomatoes and simmer for 10 minutes until slightly thickened.",
    "Stir in cream and season generously. Toss with pasta and serve."
  ]
}

Important:
- inPantry: true ONLY when the ingredient is clearly in the available list above
- Macros must be realistic estimates (not aspirational — real calories)
- Steps should be clear, practical, and written for a home cook
- Toddler-friendly tag = safe for a 2 year old (no honey, whole nuts, excessive chilli)
- Make it genuinely delicious — these people want to eat well, not just get by`,
        },
      ],
    });

    const raw = response.content[0].text.trim();
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let recipes;
    try {
      recipes = JSON.parse(cleaned);
    } catch {
      console.error('Recipe JSON parse failed. Raw:', raw.substring(0, 300));
      return res.status(500).json({ error: 'Failed to parse recipes. Please try again.' });
    }

    // Ensure IDs and basic shape
    recipes = recipes.map((r, i) => ({
      id: r.id || `recipe_${i + 1}`,
      title: r.title || 'Recipe',
      emoji: r.emoji || '🍽️',
      description: r.description || '',
      trending: !!r.trending,
      trendSource: r.trendSource || null,
      tags: Array.isArray(r.tags) ? r.tags : [],
      servings: r.servings || 4,
      prepTime: r.prepTime || '30 minutes',
      macros: r.macros || { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
      ingredientsNeeded: Array.isArray(r.ingredientsNeeded) ? r.ingredientsNeeded : [],
      steps: Array.isArray(r.steps) ? r.steps : [],
    }));

    const hasTrending = recipes.some(r => r.trending);

    return res.status(200).json({ recipes, hasTrending, usedLiveSearch: hasTrendingData });
  } catch (err) {
    console.error('Recipes API error:', err);
    return res.status(500).json({ error: err.message || 'Recipe generation failed. Please try again.' });
  }
}
