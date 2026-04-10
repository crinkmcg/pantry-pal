// Receipt scanner — reads a photo of a supermarket receipt
// Extracts: items bought (to update pantry), total spend, store name, date

import Anthropic from '@anthropic-ai/sdk';

export const config = {
  api: { bodyParser: { sizeLimit: '12mb' } },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set' });

  const { imageBase64, mediaType = 'image/jpeg' } = req.body;
  if (!imageBase64) return res.status(400).json({ error: 'No image provided' });

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: mediaType, data: imageBase64 },
            },
            {
              type: 'text',
              text: `You are reading a supermarket receipt. Extract all the information from it.

Return ONLY a valid JSON object — no markdown, no explanation. Format:

{
  "storeName": "Waitrose",
  "date": "2025-04-10",
  "totalSpend": 47.82,
  "currency": "GBP",
  "items": [
    {
      "name": "semi-skimmed milk",
      "quantity": "2 pints",
      "price": 1.35,
      "category": "dairy",
      "icon": "🥛",
      "addToPantry": true
    }
  ]
}

Rules:
- storeName: the supermarket name as written (e.g. "Waitrose", "Tesco", "M&S")
- date: ISO format YYYY-MM-DD, or null if not visible
- totalSpend: the final total as a number, or null if not visible
- currency: "GBP" for UK receipts, "USD" for US, etc. Default to "GBP" if unclear
- items: all grocery/food line items (skip bags, loyalty points, discounts as separate items — fold discounts into the price)
- name: simple readable name
- quantity: infer from the receipt or write "1 unit" if unclear
- price: item price as a number (after any discount)
- category: one of: produce, dairy, meat, seafood, pantry, condiments, beverages, frozen, bakery, baby, other
- icon: relevant single food emoji
- addToPantry: true for food/grocery items, false for bags, stamps, non-food items

If you cannot read part of the receipt clearly, do your best and skip items you genuinely cannot make out.`,
            },
          ],
        },
      ],
    });

    const raw = response.content[0].text.trim();
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();

    let receipt;
    try {
      receipt = JSON.parse(cleaned);
    } catch {
      return res.status(500).json({ error: 'Could not read the receipt. Please try again with a clearer photo.' });
    }

    // Add IDs to items and timestamps
    receipt.scannedAt = new Date().toISOString();
    receipt.items = (receipt.items || []).map((item, i) => ({
      id: `receipt_${Date.now()}_${i}`,
      ...item,
      addedAt: new Date().toISOString(),
    }));

    return res.status(200).json(receipt);
  } catch (err) {
    console.error('Receipt API error:', err);
    return res.status(500).json({ error: err.message || 'Receipt scan failed. Please try again.' });
  }
}
