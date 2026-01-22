import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export async function POST(request: NextRequest) {
  try {
    const {
      apiKey,
      fileContent,
      fileName,
      additionalInstructions,
      temperature,
    } = await request.json();

    if (!apiKey || !fileContent) {
      return NextResponse.json(
        { error: "API Key and File Content are required" },
        { status: 400 },
      );
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-pro",
      generationConfig: {
        temperature: parseFloat(temperature) || 0.7,
      },
    });

    const prompt = `
      You are an expert technical project manager and software engineer.
      Analyze the following source code file and generate a purely JSON response representing a Jira ticket.
      
      File Name: ${fileName}
      
      Additional Instructions from User:
      ${additionalInstructions || "None"}
      
      Source Code:
      \`\`\`
      ${fileContent.substring(0, 30000)} // Truncate to avoid limits if necessary, though 1.5 has large context
      \`\`\`
      
      Output strictly valid JSON with the following structure (no markdown code blocks, just raw JSON):
      {
        "summary": "A concise summary of the work related to this file or necessary refactoring/features",
        "description": "A detailed technical description of what needs to be done or what this code does, using Jira Text Formatting (e.g., *bold*, {{monospaced}}, etc.)",
        "issuetype": "Task",
        "labels": ["ai-generated", "code-analysis"]
      }
    `;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    let text = response.text();

    // Clean up if model returns markdown code blocks
    text = text
      .replace(/^```json/, "")
      .replace(/```$/, "")
      .trim();

    return NextResponse.json(JSON.parse(text));
  } catch (error: any) {
    console.error("Analysis Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to analyze code" },
      { status: 500 },
    );
  }
}
