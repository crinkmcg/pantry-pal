// Smart shopping list generator
// Looks at what's in the pantry and suggests what to buy for a balanced family week

import Anthropic from '@anthropic-ai/sdk';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set' });
  }

  const { ingredients = [], recipes = [], missingEssentials = [] } = req.body;

  const pantryList = ingredients.length > 0
    ? ingredients.map(i => `${i.name} (${i.quantity})`).join(', ')
    : 'Nothing tracked yet';

  const recipeList = recipes.length > 0
    ? recipes.map(r => r.title).join(', ')
    : 'None selected yet';

  const essentialsList = missingEssentials.length > 0
    ? `\n\nHOUSEHOLD ESSENTIALS THAT ARE CURRENTLY OUT OF STOCK — always add these first:\n${missingEssentials.map(e => `• ${e.icon} ${e.name}`).join('\n')}`
    : '';

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: `You are a smart grocery shopping assistant for a family:
- Wife: vegetarian
- Husband (Chris): eats meat
- 2-year-old toddler: eats meat, needs toddler-friendly foods

Currently in their pantry/fridge:
${pantryList}

Recipes they've been looking at:
${recipeList}
${essentialsList}

Generate a smart, complete weekly shopping list. It should:
1. ALWAYS include all household essentials listed as out of stock above (top priority)
2. Cover fresh produce they are likely running low on or missing
3. Include protein options for both the vegetarian wife AND meat-eating husband/toddler
4. Include simple, healthy toddler snacks and foods (e.g. yoghurt, fruit pouches, soft bread)
5. Stock pantry basics that seem missing
6. NOT duplicate items clearly already in their pantry in good quantity
7. Focus on fresh, healthy, real food — not ultra-processed
8. Be practical for a family weekly shop

Return ONLY a valid JSON array. No markdown, no extra text. Each item:
{
  "id": "item_1",
  "name": "cherry tomatoes",
  "quantity": "2 punnets",
  "category": "produce",          // one of: produce, dairy, meat, seafood, bakery, pantry, frozen, beverages, baby, other
  "icon": "🍅",
  "note": "for salads and pasta"  // short helpful note, or null
}

Return 18-26 items. Group them logically (all produce together, all dairy together etc — just use appropriate categories).`,
        },
      ],
    });

    const raw = response.content[0].text.trim();
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let items;
    try {
      items = JSON.parse(cleaned);
    } catch {
      return res.status(500).json({ error: 'Failed to generate shopping list. Please try again.' });
    }

    // Ensure IDs and checked state
    items = items
      .filter(item => item && typeof item.name === 'string')
      .map((item, i) => ({
        id: item.id || `shop_${Date.now()}_${i}`,
        name: item.name,
        quantity: item.quantity || '',
        category: item.category || 'other',
        icon: item.icon || '🛒',
        note: item.note || null,
        checked: false,
      }));

    return res.status(200).json({ items, count: items.length });
  } catch (err) {
    console.error('Shopping API error:', err);
    return res.status(500).json({ error: err.message || 'Shopping list generation failed.' });
  }
}
