# AI Creative Price Tracker — Data Schema (v1, draft for approval)

Lives in `ai-price-tracker/` and deploys next to Cosmos Atlas on the existing GitHub Pages site:
`https://talmittelman.github.io/Tal-Mittelman/ai-price-tracker/`

```
ai-price-tracker/
  index.html
  assets/            app.js, styles.css, icons
  data/
    platforms.json   ← NEW: registry of every platform the job crawls
    models.json      ← one entry per model VARIANT, each with platforms[]
    deals.json
    changelog.json   ← daily brief + itemised changes
    history.json     ← price history for sparklines
  SCHEMA.md
  README.md
```

---

## Ground rules (enforced by the UI and by the daily job's prompt)

1. **A price is a number or `null`. Never a string, never a guess.** Verification status lives in its own field (`verification`), so sorting and math never break.
2. **Every price and deal carries a `source_url`.** No source → `verification: "unverified"`, `normalized_cost: null`, shown greyed out.
3. **Stale is computed, not stored.** UI flags anything with `last_verified` older than 14 days.
4. **"Cheapest route" is computed in the browser** from `platforms[]`, never stored, so it can't drift from the prices.
5. **The job never touches editorial fields** (`strengths`, `quality_tier`) on existing models — those are yours. It only fills them for newly discovered models.

---

## Normalized units

| Category | Unit (`normalized_cost`, USD) | Basis |
|---|---|---|
| video | per **5-second clip at 1080p** | audio **off** if optional; otherwise noted |
| image | per **1 image, standard res** (≈1MP / 1024², or the platform's default) | |
| audio — tts / sfx | per **1 minute** of output | |
| audio — music | per **1 minute** of output | Suno etc. priced per song → divided by typical song length, noted |
| upscale — image | per **1 image upscaled to ~4K** (2× from 2K or 4× from 1K) | |
| upscale — video | per **5-second clip to 4K** | |
| lipsync | per **5-second clip** | |
| 3d | per **1 generated mesh** (textured, default settings) | |

**When a model can't hit the basis** (e.g. max 768p, or min clip length is 6s), it's normalized at its closest native setting and the platform entry says so in `normalization.resolution_used` / `normalization.basis`. The UI shows a small `≠1080p` marker so you never compare a 720p price against a 1080p one blindly.

---

## `platforms.json`

```json
{
  "platforms": [
    {
      "id": "fal",
      "name": "fal.ai",
      "type": "aggregator",               // aggregator | vendor | creative-suite
      "url": "https://fal.ai",
      "pricing_page": "https://fal.ai/pricing",
      "changelog_url": "https://blog.fal.ai",
      "x_handle": "fal",
      "pricing_model": "api",             // api | credits | subscription | mixed
      "notes": "Pay-per-use, no subscription. Prices listed per model page."
    }
  ]
}
```

Adding a platform = add one object here. The daily job reads this list as its crawl targets.

---

## `models.json`

**One entry per model *variant*** — `Kling 2.6 Pro` and `Kling 2.6 Standard` are separate entries, grouped by `family`. Otherwise "cheapest route" would compare Standard on one platform against Pro on another and lie to you.

```json
{
  "schema_version": 1,
  "updated_at": "2026-11-01T06:00:00+02:00",
  "tiers": {                                     // Budget / Mid / Premium thresholds, USD per normalized unit
    "video":   { "budget_max": 0.50, "mid_max": 1.50 },
    "image":   { "budget_max": 0.03, "mid_max": 0.08 },
    "audio":   { "budget_max": 0.10, "mid_max": 0.30 },
    "upscale": { "budget_max": 0.10, "mid_max": 0.50 },
    "lipsync": { "budget_max": 0.50, "mid_max": 1.50 },
    "3d":      { "budget_max": 0.20, "mid_max": 0.60 }
  },
  "models": [
    {
      "id": "kling-2-6-pro",                     // stable slug — key for history.json, never changes
      "model": "Kling 2.6 Pro",
      "family": "Kling",
      "vendor": "Kuaishou",
      "category": "video",                       // image | video | audio | 3d | upscale | lipsync
      "subtype": null,                           // audio: tts | music | sfx ; upscale: image | video ; else null
      "version": "2.6",
      "release_date": "2026-xx-xx",              // YYYY-MM-DD, null if unknown
      "status": "stable",                        // stable | beta | early-access | waitlist | deprecated
      "quality_tier": "top",                     // top | high | standard — editorial, yours to override
      "strengths": "Best motion physics for product hero shots",
      "max_resolution": "1080p",
      "max_duration_s": 10,
      "supports": ["text-to-video", "image-to-video", "start-end-frame", "native-audio", "api"],
      "official_url": "https://klingai.com",
      "platforms": [
        {
          "platform_id": "fal",
          "url": "https://fal.ai/models/...",    // the model's page on that platform
          "pricing_model": "api",                // api | credits | subscription
          "raw_price": "$0.07 per second",        // exactly as listed, human-readable
          "normalized_cost": 0.35,                // number or null
          "normalization": {
            "basis": "5s @1080p, audio off",
            "resolution_used": "1080p",
            "math": "0.07 × 5s = $0.35",
            "assumptions": []
          },
          "min_commit_usd": 0,                    // cheapest plan you must hold to use this route (0 = pay-as-you-go)
          "unlimited": null,                      // or { "plan": "Ultimate", "price_usd_month": 99, "conditions": "relaxed queue" }
          "free_tier": null,                      // e.g. "66 free credits/day"
          "verification": "verified",             // verified | unverified
          "last_verified": "2026-11-01",
          "source_url": "https://fal.ai/models/..."
        },
        {
          "platform_id": "higgsfield",
          "pricing_model": "credits",
          "raw_price": "12 credits per 5s",
          "normalized_cost": 0.42,
          "normalization": {
            "basis": "5s @1080p",
            "resolution_used": "1080p",
            "math": "12 cr × $0.035/cr = $0.42",
            "assumptions": ["Creator plan $X/mo for Y credits → $0.035/credit", "Assumes all monthly credits get used"]
          },
          "min_commit_usd": 29,
          "verification": "verified",
          "last_verified": "2026-11-01",
          "source_url": "https://higgsfield.ai/pricing"
        }
      ]
    }
  ]
}
```
*(numbers above are illustrative only — not real prices)*

**Credit/subscription rule:** cost per credit = the lowest paid plan that unlocks the model, assuming you use every credit. That flatters subscriptions, so `min_commit_usd` is shown next to the price: "$0.42/clip · needs $29/mo". Unlimited plans can't be priced per clip → `normalized_cost` stays as the credit price and the route gets an **Unlimited** badge.

---

## `deals.json`

```json
{
  "deals": [
    {
      "id": "higgsfield-2026-11-unlimited-kling",
      "platform_id": "higgsfield",
      "model_ids": ["kling-2-6-pro"],            // [] = platform-wide
      "type": "unlimited-window",                // discount | code | free-credits | unlimited-window | program | beta-access
      "description": "Unlimited Kling 2.6 generations on annual plans",
      "value": "Unlimited for 7 days",           // human-readable
      "value_usd": null,                         // estimated $ value when computable (credits × $/credit), else null
      "value_pct": null,                         // % off when it's a discount
      "code": null,
      "starts": "2026-11-01T00:00:00Z",
      "expires": "2026-11-08T00:00:00Z",         // ISO with timezone; null = ongoing
      "verification": "verified",
      "last_verified": "2026-11-01",
      "source_url": "https://..."
    }
  ]
}
```
Sort order for Hot Deals: `value_usd` desc → `value_pct` desc → soonest expiry. Unlimited windows pin to the top. Expired deals are removed by the job and logged as `deal-expired`.

---

## `changelog.json`

```json
{
  "days": [
    {
      "date": "2026-11-01",
      "brief": [                                 // 3–5 headlines → "Today's Brief"
        "Kling 2.6 Pro dropped 20% on fal.ai — now cheapest route at $0.35/clip",
        "Higgsfield unlimited Kling window ends Nov 8"
      ],
      "entries": [
        {
          "type": "price-drop",                  // new-model | price-drop | price-rise | new-deal | deal-expired | beta-opened | status-change | new-platform-route | went-stale
          "model_id": "kling-2-6-pro",
          "platform_id": "fal",
          "summary": "Price per second $0.0875 → $0.07",
          "old": 0.4375,
          "new": 0.35,
          "source_url": "https://..."
        }
      ]
    }
  ]
}
```
Kept to the last 90 days; UI shows 30.

---

## `history.json`

```json
{
  "kling-2-6-pro": {
    "fal":        [["2026-10-01", 0.4375], ["2026-11-01", 0.35]],
    "higgsfield": [["2026-10-01", 0.42]]
  }
}
```
A point is appended **only when the price changes** (plus a seed point). Sparklines render as step lines up to today — small file, accurate shape.
