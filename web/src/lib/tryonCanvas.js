// Renders a crisp studio lookbook preview PNG combining the user's portrait
// and the selected garment cutouts on the warm studio backdrop (#EAE8E4).

function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export async function renderTryOnCardPng({ profilePhoto, profileName, garments = [], disclaimer = '' }) {
  const W = 900;
  const H = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Outer white polaroid-style frame matching the reel modal
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Studio inner backdrop
  ctx.fillStyle = '#eae8e4';
  ctx.fillRect(42, 42, W - 84, H - 180);

  // Subtle floor horizon line
  ctx.fillStyle = '#e0ddd8';
  ctx.fillRect(42, H - 270, W - 84, 132);

  // Draw portrait nicely on left-center of studio
  if (profilePhoto) {
    try {
      const portrait = await loadImg(profilePhoto);
      const boxW = 450;
      const boxH = 760;
      const scale = Math.min(boxW / portrait.width, boxH / portrait.height);
      const dw = portrait.width * scale;
      const dh = portrait.height * scale;
      const dx = 66 + (boxW - dw) / 2;
      const dy = H - 150 - dh;
      ctx.save();
      ctx.drawImage(portrait, dx, dy, dw, dh);
      ctx.restore();
    } catch {
      // ignore missing photo error
    }
  }

  // Draw garments cleanly arranged on right studio rail column
  const colX = 530;
  const slotCount = Math.min(garments.length, 4);
  const slotH = slotCount > 0 ? Math.min(220, 740 / slotCount) : 200;

  for (let i = 0; i < slotCount; i += 1) {
    const g = garments[i];
    if (!g?.imagePath) continue;
    try {
      const img = await loadImg(g.imagePath);
      const maxW = 290;
      const maxH = slotH - 18;
      const scale = Math.min(maxW / img.width, maxH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = colX + (maxW - dw) / 2;
      const dy = 90 + i * slotH + (maxH - dh) / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(27,46,68,0.14)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } catch {
      // skip
    }
  }

  // Footer caption inside white frame
  ctx.fillStyle = '#1b2e44';
  ctx.font = '400 28px Georgia, serif';
  ctx.fillText(`My Wardrobe lookbook · ${profileName || 'You'}`, 46, H - 82);

  ctx.fillStyle = '#4f5d6d';
  ctx.font = '400 18px system-ui, sans-serif';
  const note = disclaimer || 'Studio preview composed from your photo and wardrobe pieces.';
  ctx.fillText(note.slice(0, 76), 46, H - 46);

  return canvas.toDataURL('image/png');
}
