// Packs the itch.io source models into small web-ready GLBs.
//   node pack.mjs <assetsDir> <outDir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, prune, dedup, resample, quantize, unpartition } from '@gltf-transform/functions';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [A, OUT] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(OUT, { recursive: true });

// ---- hero: Quaternius Universal Animation Library 1 + 2 (CC0), trimmed to the clips the game uses
const KEEP1 = ['Idle_Loop', 'Sprint_Loop', 'Jog_Fwd_Loop', 'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Roll', 'Punch_Cross', 'Hit_Chest', 'Dance_Loop', 'Death01', 'Swim_Idle_Loop', 'Crouch_Idle_Loop'];
// The last four only exist in the paid UAL2 [Source] tier; they are picked up automatically if you point this at that file.
const KEEP2 = ['NinjaJump_Idle_Loop', 'NinjaJump_Start', 'Slide_Loop', 'ClimbUp_1m', 'Hit_Knockback', 'Melee_Hook', 'WallRun_L', 'WallRun_R', 'LiftAir_Fall_Loop', 'DoubleJump'];
{
  const doc = await io.read(path.join(A, 'quaternius-ual/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb'));
  const root = doc.getRoot();
  for (const a of root.listAnimations()) if (!KEEP1.includes(a.getName())) { for (const c of a.listChannels()) c.dispose(); for (const s of a.listSamplers()) s.dispose(); a.dispose(); }
  const byName = new Map(root.listNodes().map((n) => [n.getName(), n]));
  const before = new Set(root.listNodes());
  const scenesBefore = new Set(root.listScenes());
  const src = await io.read(path.join(A, 'quaternius-ual2/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb'));
  console.log('UAL2 clips:', src.getRoot().listAnimations().map((a) => a.getName()).join(', '));
  mergeDocuments(doc, src);
  for (const a of root.listAnimations()) {
    const fromSrc = a.listChannels().some((c) => c.getTargetNode() && !before.has(c.getTargetNode()));
    if (!fromSrc) continue;
    if (!KEEP2.includes(a.getName())) { for (const c of a.listChannels()) c.dispose(); for (const s of a.listSamplers()) s.dispose(); a.dispose(); continue; }
    for (const c of a.listChannels()) {
      const t = byName.get(c.getTargetNode().getName());
      if (t) c.setTargetNode(t); else c.dispose();
    }
  }
  for (const s of root.listScenes()) if (!scenesBefore.has(s)) s.dispose();
  for (const n of root.listNodes()) if (!before.has(n)) n.dispose();
  for (const sk of root.listSkins()) if (!sk.listParents().some((p) => p.propertyType === 'Node')) sk.dispose();
  await doc.transform(unpartition(), resample({ tolerance: 0.0008 }), dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 8 }));
  const out = path.join(OUT, 'hero.glb');
  await io.write(out, doc);
  console.log('hero.glb', (fs.statSync(out).size / 1024 | 0) + 'KB', root.listAnimations().map((a) => a.getName()).join(', '));
}

// ---- enemies: Quaternius Sci-Fi Essentials Kit (CC0); base colour only, textures downscaled
async function enemy(name, outName, size) {
  const doc = await io.read(path.join(A, 'quaternius-scifi-essentials/glTF', name + '.gltf'));
  const root = doc.getRoot();
  for (const m of root.listMaterials()) { m.setNormalTexture(null); m.setOcclusionTexture(null); m.setMetallicRoughnessTexture(null); m.setEmissiveTexture(null); m.setMetallicFactor(0.2); m.setRoughnessFactor(0.6); }
  await doc.transform(prune());
  for (const t of root.listTextures()) {
    const tmpIn = path.join(OUT, '_in.png'), tmpOut = path.join(OUT, '_out.jpg');
    fs.writeFileSync(tmpIn, t.getImage());
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmpIn, '-vf', `scale=${size}:${size}:flags=lanczos`, '-q:v', '3', tmpOut]);
    t.setImage(fs.readFileSync(tmpOut)).setMimeType('image/jpeg').setURI('');
    fs.unlinkSync(tmpIn); fs.unlinkSync(tmpOut);
  }
  await doc.transform(unpartition(), resample(), dedup(), prune(), quantize());
  const out = path.join(OUT, outName);
  await io.write(out, doc);
  console.log(outName, (fs.statSync(out).size / 1024 | 0) + 'KB', root.listAnimations().map((a) => a.getName()).join(', '));
}
await enemy('Enemy_EyeDrone', 'drone.glb', 512);
await enemy('Enemy_Trilobite', 'boss.glb', 1024);

// ---- traffic: Kenney Car Kit (CC0)
for (const car of ['taxi', 'sedan', 'suv', 'van', 'police', 'truck', 'delivery']) {
  const doc = await io.read(path.join(A, 'kenney-car-kit/Models/GLB format', car + '.glb'));
  await doc.transform(unpartition(), dedup(), prune());
  const out = path.join(OUT, 'car-' + car + '.glb');
  await io.write(out, doc);
  console.log(path.basename(out), (fs.statSync(out).size / 1024 | 0) + 'KB');
}
