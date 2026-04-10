// Receives a photo of the fridge/pantry and returns a list of detected ingredients
// Uses Claude's vision capability to identify what's in the image

import Anthropic from '@anthropic-ai/sdk';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '12mb',
    },
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not set. Please check your environment variables.' });
  }

  const { imageBase64, mediaType = 'image/jpeg' } = req.body;

  if (!imageBase64) {
    return res.status(400).json({ error: 'No image provided' });
  }

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  try {
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1500,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: mediaType,
                data: imageBase64,
              },
            },
            {
              type: 'text',
              text: `You are scanning a fridge or pantry for a family. Carefully look at this image and list ALL visible food items and ingredients.

Return ONLY a valid JSON array — no markdown, no explanation, just the JSON.

Each item must have these exact fields:
- "name": simple ingredient name (e.g. "chicken breast", "cheddar cheese", "carrots")
- "quantity": your best estimate (e.g. "6 eggs", "1 carton", "half bunch", "approx. 500g")
- "category": one of exactly: produce, dairy, meat, seafood, pantry, condiments, beverages, frozen, other
- "icon": a single relevant food emoji

Be thorough — include everything you can see clearly. Skip anything you cannot confidently identify.

Example output:
[
  {"name": "eggs", "quantity": "8 eggs", "category": "dairy", "icon": "🥚"},
  {"name": "semi-skimmed milk", "quantity": "1 full carton", "category": "dairy", "icon": "🥛"},
  {"name": "broccoli", "quantity": "1 head", "category": "produce", "icon": "🥦"}
]`,
            },
          ],
        },
      ],
    });

    const raw = response.content[0].text.trim();

    // Strip markdown code fences if Claude added them
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    let ingredients;
    try {
      ingredients = JSON.parse(cleaned);
    } catch {
      console.error('JSON parse failed. Raw:', raw);
      return res.status(500).json({
        error: 'Could not parse the ingredient list. Please try again.',
        debug: raw.substring(0, 200),
      });
    }

    // Validate and add IDs
    const result = ingredients
      .filter(item => item && typeof item.name === 'string')
      .map((item, i) => ({
        id: `scan_${Date.now()}_${i}`,
        name: item.name,
        quantity: item.quantity || 'some',
        category: item.category || 'other',
        icon: item.icon || '🍽️',
        addedAt: new Date().toISOString(),
      }));

    return res.status(200).json({ ingredients: result, count: result.length });
  } catch (err) {
    console.error('Scan API error:', err);
    return res.status(500).json({ error: err.message || 'Scan failed. Please try again.' });
  }
}
