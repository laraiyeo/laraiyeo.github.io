# The people in 3D

These scripts make `src/components/world3d/body/human.js` (the body, its clothes and hair, and how they hang on 22
joints) and `body/motion.js` (recorded movement on the same joints). The app only needs those two files: run this again
only to change the body or add a movement.

## What it's made from

| Folder in `data/` | Files | From | Licence |
|---|---|---|---|
| `makehuman/` | `base.obj`, `default.mhskel`, `default_weights.mhw`, and in `targets/` the seven `.target` files named in `mh.py` (`load`) | [MakeHuman](https://github.com/makehumancommunity/makehuman), `makehuman/data` | CC0 (its assets) |
| `quaternius/` | `ual1.glb`, `ual2.glb`: Universal Animation Library 1 and 2 | [Quaternius](https://quaternius.com) | CC0 |
| `cmu/` | `09_01`, `10_05`, `11_01`, `13_41`, `16_35`, `76_11`, `90_16`, `102_28` (`.bvh`) | [CMU motion capture](http://mocap.cs.cmu.edu), as BVH by B. Hahne ([copy](https://github.com/una-dinosauria/cmu-mocap)) | free to use, commercially too |

CMU asks for this line in the credits: *The data used in this project was obtained from mocap.cs.cmu.edu. The database
was created with funding from NSF EIA-0196217.*

`data/` is not in git. Put it somewhere else with `FIGURE_DATA=<folder>`.

## Building

Python 3 with `numpy scipy pillow fast_simplification`, and Node. About two minutes:

```bash
cd scripts/figure
python pack.py      # human.json, and pictures of it (p_all.png, w2.png)
python motion.py    # motion.json
node emit.js        # writes both into src/components/world3d/body
```

- `mh.py`: loads the MakeHuman body and makes an athlete of it, in metres. `render` draws a picture without a screen
- `bake.py`: the kit, the long clothes and the hair, cut from that body, and which joint moves what
- `pack.py`: three sizes of him (about 7000, 2000 and 560 triangles), soft shadow, 20 bytes a corner
- `mo.py`: reads BVH and GLB movement and puts it on our joints
- `clips.py`: how a loop is found and closed, feet on the ground; the gaits and the standing about
- `motion.py`: kicks, jumps, slides, falls. To add one: `add('name', once(bvh('NN_NN'), 'name', from, to), at=…)` in
  seconds, `at` being when the ball is met. `rig.js` plays it

`node _tests/human3d.js` checks the result: whole meshes, feet that stay planted, no jumps between movements.
