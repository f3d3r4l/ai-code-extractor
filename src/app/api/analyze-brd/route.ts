import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export async function POST(request: NextRequest) {
  try {
    const { apiKey, brdContent, temperature } = await request.json();

    if (!apiKey || !brdContent) {
      return NextResponse.json(
        { error: "API Key and BRD Content are required" },
        { status: 400 },
      );
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-pro",
      generationConfig: {
        temperature: parseFloat(temperature) || 0.3,
      },
    });

    const prompt = `
      You are an expert Business Analyst and Technical Project Manager.
      
      Analyze the following Business Requirements Document (BRD) and identify EVERY distinct functional requirement.
      
      For each requirement, generate a concise but descriptive ticket title that clearly captures the scope of work.
      
      Rules:
      - Be thorough — do NOT miss any requirement, even small ones.
      - Each title should be actionable and specific (e.g. "Implement user login with email and password", not just "Login").
      - Cover functional, non-functional, integration, and UI requirements.
      - Group related sub-requirements into a single ticket where it makes sense, but split complex ones into multiple tickets.
      - Output ONLY a valid JSON array of strings. No markdown, no explanation.
      
      BRD Content:
      ---
      ${brdContent}
      ---
      
      Output strictly a valid JSON array of strings. Example format:
      ["Ticket Title 1", "Ticket Title 2", "Ticket Title 3"]
    `;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    let text = response.text();

    // Clean up if model returns markdown code blocks
    text = text
      .replace(/^```json\s*/, "")
      .replace(/^```\s*/, "")
      .replace(/```$/, "")
      .trim();

    const tickets = JSON.parse(text);

    if (!Array.isArray(tickets)) {
      throw new Error("AI did not return a valid array of ticket titles");
    }

    return NextResponse.json({ tickets });
  } catch (error: any) {
    console.error("BRD Analysis Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to analyze BRD" },
      { status: 500 },
    );
  }
}
