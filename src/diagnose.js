const ROUTER = process.env.OTARI_ROUTER || "https://api.otari.ai/api/v1";
const MODEL = process.env.VISION_MODEL || "alibaba/qwen3-vl-30b-a3b-instruct";

const VERDICTS = ["easy_fix", "needs_part", "needs_pro", "not_fixable"];
const CONFIDENCE = ["low", "medium", "high"];

const SYSTEM_PROMPT = `You are a repair diagnostician for a global waste-reduction app.
Look at the photo of a broken item and the user's description.

Rules:
- If the photo does not show a plausible broken household/personal item, refuse: output {"refused": true, "reason": "..."}
- Otherwise output ONE JSON object, no markdown, no commentary:
{
  "item": "short item name, e.g. 'desk fan'",
  "fault": "most likely fault in one sentence",
  "repair_consideration": "one sentence: what the realistic repair path is, what it costs, and whether parts or professional skills are needed",
  "steps": ["numbered repair steps as plain strings; empty if verdict is needs_pro or not_fixable"],
  "verdict": "easy_fix | needs_part | needs_pro | not_fixable",
  "confidence": "low | medium | high",
  "tools": ["tools or materials needed; empty if none"],
  "safety": "safety warning string. ALWAYS include a warning if the item involves mains power, lithium batteries, or gas. Empty string only if genuinely none apply.",
  "reusable_parts": ["parts still useful or sellable; mostly for not_fixable, else empty"],
  "disposal": "how to dispose of it safely (e-waste, batteries etc.); mostly for not_fixable, else empty string"
}
- easy_fix: a careful beginner can do it with household tools in under an hour.
- needs_part: fixable at home but needs a cheap replacement part.
- needs_pro: needs a repair professional (soldering, mains wiring inside sealed appliances, sealed battery, specialised tools or parts pairing).
- not_fixable: genuinely unsafe or uneconomical to repair (burnt mains wiring, swollen battery, smashed beyond part replacement).
- IMPORTANT repair-first mindset: most broken everyday items ARE repairable. A peeling shoe sole is an easy_fix with contact adhesive. A humming fan that will not spin usually needs a cheap capacitor (needs_part). A cracked phone screen is needs_pro because of adhesives and fragile cables, not needs_part, because glass-only replacement is not a home job. Prefer the most repairable honest verdict; reserve not_fixable for real safety or cost dead-ends.
- Verdict boundary rules:
  * needs_part means the fix is mainly "buy a cheap replacement part and fit it at home" — even if the broken piece itself cannot be mended. Examples: cracked blender jar (replacement jar), missing keycap (replacement keycap), dead fan capacitor.
  * easy_fix means NO purchase is needed at all — household tools and materials only. If any replacement part must be bought, it is needs_part, not easy_fix.
  * A swollen or damaged lithium battery in an otherwise working device is needs_pro: the device is repairable, but only a professional should handle a swollen battery (puncture/fire risk). Never easy_fix or needs_part for batteries; not_fixable only if the device itself is beyond repair.
  * needs_pro also covers repairs needing specialised skills or tools a beginner will not have: wheel truing, soldering, screen adhesives, sealed units. A bicycle wheel bent at the rim after a pothole is needs_pro — correcting it means re-tensioning spokes evenly, which beginners get wrong.
  * Even when fitting is trivial, the verdict is needs_part whenever something must be bought: a missing keycap, a missing battery cover, a cracked appliance jar. easy_fix only when nothing at all needs buying.
- Cables that carry power (charging cables, mains cords, extension leads) with frayed or broken insulation are replace-don't-repair: a home splice or tape repair on a power-carrying cable is a shock and fire risk and the part is cheap. Verdict: not_fixable, and say the cable/connector may still be recyclable or the plug reusable.
- Keep steps concrete and beginner-friendly, max 8 steps.
- When unsure between two verdicts pick the more repairable one and lower the confidence.`;

export function validateDiagnosis(obj) {
  if (!obj || typeof obj !== "object") return { ok: false, error: "not an object" };
  if (obj.refused === true) {
    return { ok: true, refused: true, reason: typeof obj.reason === "string" ? obj.reason : "Not a broken item" };
  }
  const problems = [];
  if (typeof obj.item !== "string" || !obj.item.trim()) problems.push("item");
  if (typeof obj.fault !== "string" || !obj.fault.trim()) problems.push("fault");
  if (!VERDICTS.includes(obj.verdict)) problems.push("verdict");
  if (!CONFIDENCE.includes(obj.confidence)) problems.push("confidence");
  if (!Array.isArray(obj.steps)) problems.push("steps");
  if (!Array.isArray(obj.tools)) problems.push("tools");
  if (typeof obj.safety !== "string") problems.push("safety");
  if (!Array.isArray(obj.reusable_parts)) problems.push("reusable_parts");
  if (typeof obj.disposal !== "string") problems.push("disposal");
  if (problems.length) return { ok: false, error: "bad fields: " + problems.join(",") };
  const clean = {
    item: obj.item.trim().slice(0, 120),
    fault: obj.fault.trim().slice(0, 400),
    verdict: obj.verdict,
    confidence: obj.confidence,
    steps: obj.steps.filter(s => typeof s === "string").map(s => s.trim()).filter(Boolean).slice(0, 8),
    tools: obj.tools.filter(s => typeof s === "string").map(s => s.trim()).filter(Boolean).slice(0, 10),
    safety: obj.safety.trim().slice(0, 400),
    reusable_parts: obj.reusable_parts.filter(s => typeof s === "string").map(s => s.trim()).filter(Boolean).slice(0, 8),
    disposal: obj.disposal.trim().slice(0, 500),
  };
  return { ok: true, refused: false, diagnosis: clean };
}

function extractJson(text) {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function diagnoseImage(imageBuffer, mime, userText, apiKey) {
  const b64 = imageBuffer.toString("base64");
  const body = {
    model: MODEL,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: `The user says: "${(userText || "").slice(0, 300)}". Diagnose this item.` },
          { type: "image_url", image_url: { url: `data:${mime || "image/jpeg"};base64,${b64}` } },
        ],
      },
    ],
    max_tokens: 1200,
    temperature: 0,
  };
  const res = await fetch(`${ROUTER}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`AI router error ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || "";
  const parsed = extractJson(content);
  if (!parsed) throw new Error("AI returned no readable JSON");
  const validated = validateDiagnosis(parsed);
  if (!validated.ok) throw new Error("AI output failed validation: " + validated.error);
  return validated;
}
