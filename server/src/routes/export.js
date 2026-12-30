import { Router } from 'express';
import { getStore, formatGarment, formatProfile, safeJsonParse } from '../store/index.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { computeWardrobeGaps } from '../services/stylistEngine.js';

const router = Router();
router.use(requireAuth);

router.get('/:id/export', requireOwnedProfile, async (req, res) => {
  const store = getStore();
  const profile = formatProfile(req.profileRow);
  const garments = (await store.getGarments(profile.id)).map(formatGarment);
  const wardrobeGaps = computeWardrobeGaps(garments, profile.shopping, profile);
  const memories = await store.getMemories(profile.id);
  const messages = (await store.getStylistMessages(profile.id)).map((m) => ({
    ...m,
    outfits: safeJsonParse(m.outfits_json, []),
  }));
  const history = (await store.getWearHistory(profile.id)).map((h) => ({
    ...h,
    garmentIds: safeJsonParse(h.garment_ids_json, []),
  }));

  // Never include encrypted API keys or calendar URLs in export
  res.setHeader('Content-Disposition', `attachment; filename="my-wardrobe-${profile.name.toLowerCase().replace(/[^a-z0-9]/g, '')}.json"`);
  return res.json({
    exportedAt: new Date().toISOString(),
    profile,
    garments,
    wardrobeGaps,
    memories,
    messages,
    history,
  });
});

export default router;
