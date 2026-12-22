#!/usr/bin/env bash
# Rebuilds everything from code: textures, light bake, stills, web page. About an hour on 4 CPU cores.
# QUALITY=0.05 ./build.sh gives a grainy draft in roughly 10 minutes.
set -euo pipefail
cd "$(dirname "$0")"
WORK=${WORK:-$PWD/.work}; mkdir -p "$WORK"; export QUALITY=${QUALITY:-0.4}
[ -d "$WORK/venv" ] || uv venv -q -p 3.13 "$WORK/venv"
PY="$WORK/venv/bin/python"; uv pip install -q -p "$PY" bpy==5.3.1 numpy scipy pillow pyoidn
if [ ! -d web/vendor ]; then
  (cd "$WORK" && npm pack --silent three@0.180.0 >/dev/null && tar xzf three-0.180.0.tgz)
  T="$WORK/package"; mkdir -p web/vendor/postprocessing web/vendor/shaders
  cp "$T"/build/three.{module,core}.min.js "$T/LICENSE" web/vendor/
  for f in EffectComposer RenderPass UnrealBloomPass Pass ShaderPass MaskPass; do cp "$T/examples/jsm/postprocessing/$f.js" web/vendor/postprocessing/; done
  for f in CopyShader LuminosityHighPassShader FXAAShader; do cp "$T/examples/jsm/shaders/$f.js" web/vendor/shaders/; done
fi
"$PY" generator/textures.py "$WORK/tex"
for stage in bake outdoors render export; do "$PY" generator/scene.py "$WORK" web "$stage"; done
echo "Done. Serve it with: python3 -m http.server -d web"
