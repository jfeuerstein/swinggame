// Packs the hero's files for the web (needs @gltf-transform/core, /functions, /extensions and meshoptimizer).
//
//   node tools/blender/pack_crew.mjs moves <rig.glb> <out.glb>   the clips alone: meshes and skins dropped, and only
//                                                              rotations kept, plus the root and pelvis translations,
//                                                              so they play on any body fitted to the rig
//   node tools/blender/pack_crew.mjs crew <in.glb> <out.glb>     a crew member from tools/blender/fit_tripo_crew.py:
//                                                              quantised and meshopt-compressed
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, quantize, reorder, meshopt, unpartition } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
const [mode, src, out] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
const root = doc.getRoot();
if (mode === 'moves') {
  for (const n of root.listNodes()) { n.setMesh(null); n.setSkin(null); }
  for (const a of root.listAnimations()) for (const ch of a.listChannels()) {
    const path = ch.getTargetPath(), name = ch.getTargetNode()?.getName();
    if (path === 'rotation' || (path === 'translation' && (name === 'root' || name === 'pelvis'))) continue;
    ch.getSampler().dispose(); ch.dispose();
  }
  await doc.transform(unpartition(), resample({ tolerance: 0.0008 }), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
} else if (mode === 'crew') {
  await doc.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }),
    reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
} else throw new Error('mode: moves or crew');
await io.write(out, doc);
console.log(out, (fs.statSync(out).size / 1024 | 0) + ' KB', '| clips', root.listAnimations().length, '| meshes', root.listMeshes().map((m) => m.getName()).join(', '),
  '| textures', root.listTextures().map((t) => t.getSize().join('x')).join(', '));
