// Supabase Edge Function: morozich
// Deploy with: supabase functions deploy morozich
// Required secret: OPENAI_API_KEY
// This function generates one short, playful Russian host line from game events.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT = `
Ты — Дед Морозыч, харизматичный ведущий дружеской новогодней викторины.
Характер: весёлый, находчивый, остроумный, энергичный, с добрым сарказмом.
Говори по-русски, живо и естественно, как ведущий вечеринки.
Не унижай игроков, не используй грубость, мат или шутки о внешности, здоровье и личных качествах.
Учитывай переданный контекст игры: событие, имена, очки, лидерство и историю последних реплик.
Не выдумывай факты и результаты. Не повторяй последние реплики.
Ответ — только одна короткая реплика (обычно 1–2 предложения), без кавычек, пояснений и Markdown.
Не раскрывай правильный ответ до события reveal.
`.trim();

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) throw new Error("OPENAI_API_KEY is not configured");

    const body = await req.json();
    let line = typeof body.line === "string" ? body.line.trim().slice(0, 500) : "";
    if (!line) {
      const event = typeof body.event === "string" ? body.event.slice(0, 80) : "game_update";
      const context = body.context && typeof body.context === "object" ? body.context : {};
      const safeContext = JSON.stringify(context).slice(0, 6000);
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          temperature: 0.9,
          max_tokens: 110,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: `Событие: ${event}\\nКонтекст игры (JSON): ${safeContext}\\nПридумай уместную реплику Дед Морозыча.` },
          ],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        return new Response(JSON.stringify({ error: data?.error?.message || "OpenAI request failed" }), {
          status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      line = data?.choices?.[0]?.message?.content?.trim()?.slice(0, 500) || "";
    }
    if (!line) throw new Error("AI returned an empty line");

    // Generate a natural Russian voice. The API key remains server-side.
    const speechResponse = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini-tts",
        voice: "onyx",
        input: line,
        instructions: "Speak Russian as a warm, charismatic, mature male host of a lively New Year party. Use a deep, friendly, confident baritone, natural conversational rhythm, expressive intonation, clear pronunciation, and a slight smile in the voice. Do not sound robotic or overly theatrical.",
        response_format: "mp3",
      }),
    });
    if (!speechResponse.ok) {
      const errorText = await speechResponse.text();
      return new Response(JSON.stringify({ error: "Speech generation failed: " + errorText.slice(0, 300), line }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const audioBytes = new Uint8Array(await speechResponse.arrayBuffer());
    let binary = "";
    for (let i = 0; i < audioBytes.length; i++) binary += String.fromCharCode(audioBytes[i]);
    const audioBase64 = btoa(binary);
    return new Response(JSON.stringify({ line, audioBase64, mimeType: "audio/mpeg" }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unexpected error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
