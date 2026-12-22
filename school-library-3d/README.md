# School library in 3D

A walkable, photorealistic school library built entirely from code: no downloaded models, photos or textures.

| File | What it does |
| --- | --- |
| `generator/textures.py` | Draws oak, fabric, book spines, signs, posters and sky with NumPy and Pillow |
| `generator/model.py` | Builds the room and every object in metres, and lists the light fittings |
| `generator/scene.py` | Path-traces it in Blender Cycles: light bake, still renders, web export |
| `generator/views.json` | Camera positions shared by the stills and the web page |
| `web/` | The real-time walkthrough (three.js) |

Run `./build.sh` to rebuild (needs `uv` and `npm`). `web/assets` and `web/vendor` are build output and are not committed.

## How the light works

Cycles solves the bounced light twice, once for daylight and once for the lamps. The page stores both and
mixes them with the time slider. Direct sun, its shadows and all reflections are computed live.

## Changing the layout

Edit positions in `model.py` (`stacks`, `study`, `nook`, `entrance`), then rebuild. If you move large furniture,
also update the `BLOCK` list in `web/app.js`, which stops visitors walking through it.
