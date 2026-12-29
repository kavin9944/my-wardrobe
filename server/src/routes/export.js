import { Router } from 'express';
import { getDb, formatGarment, formatProfile, safeJsonParse } from '../db.js';
import { requireAuth, requireOwnedProfile } from '../auth.js';
import { computeWardrobeGaps } from '../services/stylistEngine.js';

const router = Router();
router.use(requireAuth);

router.get('/:id/export', requireOwnedProfile, (req, res) => {
  const db = getDb();
  const profile = formatProfile(req.profileRow);
  const garments = db.prepare('SELECT * FROM garments WHERE profile_id = ?').all(profile.id).map(formatGarment);
  const wardrobeGaps = computeWardrobeGaps(garments, profile.shopping, profile);
  const memories = db.prepare('SELECT id, note, source, created_at FROM memories WHERE profile_id = ?').all(profile.id);
  const messages = db
    .prepare('SELECT id, role, content, outfits_json, created_at FROM stylist_messages WHERE profile_id = ?')
    .all(profile.id)
    .map((m) => ({ ...m, outfits: safeJsonParse(m.outfits_json, []) }));
  const history = db
    .prepare('SELECT id, outfit_date, garment_ids_json, occasion, created_at FROM wear_history WHERE profile_id = ?')
    .all(profile.id)
    .map((h) => ({ ...h, garmentIds: safeJsonParse(h.garment_ids_json, []) }));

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
