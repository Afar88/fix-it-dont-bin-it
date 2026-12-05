# Eval harness

`eval.js` runs the production diagnosis prompt over the labelled test photos in
`labelled/<expected-verdict>/` and writes `results.json` with the verdict accuracy.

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

`results.json` in this folder is the committed record of the latest run.
