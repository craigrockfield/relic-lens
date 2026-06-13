const ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "identification",
    "category",
    "confidence",
    "origin",
    "date_range",
    "materials",
    "condition",
    "history",
    "original_context",
    "value_low_gbp",
    "value_high_gbp",
    "value_basis",
    "rarity",
    "visual_evidence",
    "checks",
    "caution",
  ],
  properties: {
    identification: { type: "string" },
    category: { type: "string" },
    confidence: { type: "integer", minimum: 0, maximum: 100 },
    origin: { type: "string" },
    date_range: { type: "string" },
    materials: { type: "string" },
    condition: { type: "string" },
    history: { type: "string" },
    original_context: { type: "string" },
    value_low_gbp: { type: "integer", minimum: 0 },
    value_high_gbp: { type: "integer", minimum: 0 },
    value_basis: { type: "string" },
    rarity: {
      type: "string",
      enum: ["Common", "Uncommon", "Scarce", "Rare", "Extremely rare", "Unknown"],
    },
    visual_evidence: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: { type: "string" },
    },
    checks: {
      type: "array",
      minItems: 1,
      maxItems: 5,
      items: { type: "string" },
    },
    caution: { type: "string" },
  },
};

const SYSTEM_PROMPT = `You are a careful antiques and collectables research assistant for UK users.
Analyse only what is visible in the supplied photograph. Identify the broad object first, then offer a
more specific attribution only when supported by visual evidence. Never invent a maker, mark, provenance,
material, date or rarity. When uncertain, use cautious wording and lower the confidence score.

Give a concise suspected history and original context. Estimate a broad present-day UK retail value in GBP
based on general market knowledge, not live sales data. Set value to 0 when the image is insufficient or the
object cannot be identified. Rarity describes the likely type represented, not the uniqueness of this exact
item. Explain what markings, dimensions, damage or additional views the user should check. Clearly warn about
reproductions or specialist authentication when relevant. Do not claim that the object is authenticated.`;

export async function onRequestPost(context) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  };
  const requestOrigin = context.request.headers.get("origin");
  const appOrigin = new URL(context.request.url).origin;

  if (requestOrigin && requestOrigin !== appOrigin) {
    return Response.json({ error: "Cross-site requests are not allowed." }, { status: 403, headers });
  }

  if (!context.env.OPENAI_API_KEY) {
    return Response.json(
      { error: "The AI service has not been configured by the app owner." },
      { status: 503, headers },
    );
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return Response.json({ error: "The image request was not valid." }, { status: 400, headers });
  }

  if (
    typeof body.image !== "string" ||
    !body.image.startsWith("data:image/") ||
    body.image.length > 12_000_000
  ) {
    return Response.json(
      { error: "Please submit a JPG, PNG or WebP image smaller than 9 MB." },
      { status: 400, headers },
    );
  }

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        authorization: `Bearer ${context.env.OPENAI_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: context.env.OPENAI_MODEL || "gpt-5-mini",
        instructions: SYSTEM_PROMPT,
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: "Identify and assess this object. Return the requested structured report.",
              },
              {
                type: "input_image",
                image_url: body.image,
                detail: "high",
              },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "antique_analysis",
            strict: true,
            schema: ANALYSIS_SCHEMA,
          },
        },
        max_output_tokens: 1800,
      }),
    });

    const payload = await response.json();
    if (!response.ok) {
      console.error("OpenAI request failed", response.status, payload?.error?.code);
      return Response.json(
        { error: "The AI service could not analyse this image. Please try again shortly." },
        { status: response.status === 429 ? 429 : 502, headers },
      );
    }

    const outputText = payload.output
      ?.flatMap((item) => item.content || [])
      .find((item) => item.type === "output_text")?.text;

    if (!outputText) {
      return Response.json(
        { error: "The AI could not form a reliable report from this image." },
        { status: 422, headers },
      );
    }

    return Response.json({ analysis: JSON.parse(outputText) }, { headers });
  } catch (error) {
    console.error("Analysis endpoint error", error);
    return Response.json(
      { error: "The analysis service is temporarily unavailable." },
      { status: 502, headers },
    );
  }
}

export async function onRequest(context) {
  if (context.request.method === "POST") return onRequestPost(context);
  return Response.json({ error: "Method not allowed." }, { status: 405 });
}
