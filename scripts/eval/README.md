# Eval harness

`eval.js` runs the production diagnosis prompt over the labelled test photos in
`labelled/<expected-verdict>/` and writes `results.json`. Because the model is
nondeterministic in practice even at temperature 0, every photo is diagnosed
3 times (`EVAL_PASSES` to change) and the file reports both per-pass accuracy
and per-photo majority accuracy.

```
OTARI_API_KEY=... node scripts/eval/eval.js
```

The labelled set structure:

| File | Label | Why |
|---|---|---|
| `easy_fix/shoe.jpg` | easy_fix | peeling sole: glue + clamps at home |
| `needs_part/fan.jpg` | needs_part | humming fan that won't spin: usually a dead capacitor |
| `needs_pro/screen.jpg` | needs_pro | cracked phone screen: heat, adhesives, fragile flex cables |
| `not_fixable/charger.jpg` | not_fixable | frayed mains-adjacent cable: unsafe to repair, replace and recycle |
| `easy_fix/chair.jpg` | easy_fix | wobbly chair leg: tighten the joint screws |
| `easy_fix/earpad.jpg` | easy_fix | detached headphone ear pad: clip back on |
| `needs_part/keycap.jpg` | needs_part | missing keycap: replacement part must be bought even though fitting is trivial |
| `needs_part/blenderjar.jpg` | needs_part | cracked blender jar: replacement jar |
| `needs_pro/swollen.jpg` | needs_pro | swollen battery: device is repairable but only a pro should handle the battery |
| `needs_pro/bentwheel.jpg` | needs_pro | bent rim: spoke truing needs skill and a spoke key |
| `not_fixable/powerstrip.jpg` | not_fixable | charred power strip: fire risk, replace and recycle |
| `not_fixable/microwave.jpg` | not_fixable | rusted-through microwave cavity: unsafe, replace |

`results.json` in this folder is the committed record of the latest run.
