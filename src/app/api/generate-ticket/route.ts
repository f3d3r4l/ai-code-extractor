import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export async function POST(request: NextRequest) {
  try {
    const { apiKey, title, brdContent, temperature } = await request.json();

    if (!apiKey || !title || !brdContent) {
      return NextResponse.json(
        { error: "API Key, Title, and BRD Content are required" },
        { status: 400 },
      );
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-pro",
      generationConfig: {
        temperature: parseFloat(temperature) || 0.4,
      },
    });

    const prompt = `
      You are an expert Business Analyst and Technical Project Manager.
      
      Requirement Title: ${title}
      
      Context (full BRD):
      ---
      ${brdContent}
      ---
      
      Generate a detailed Jira ticket for the above requirement.
      
      Output strictly valid JSON with the following structure (no markdown code blocks, just raw JSON):
      {
        "title": "${title}",
        "feature": "The feature name this requirement belongs to",
        "userStory": "As a [Role], I want [Action], So that [Value]",
        "acceptanceCriteria": {
          "background": "Given I am logged in as [role] and navigated to [relevant section]",
          "scenarios": [
            {
              "name": "Scenario description",
              "given": "Given [preconditions]",
              "when": "When [action]",
              "then": "Then [expected result]"
            }
          ]
        },
        "technicalDetails": [
          "Technical implementation detail 1",
          "Technical implementation detail 2"
        ],
        "qaNotes": [
          "QA testing note 1",
          "QA testing note 2"
        ],
        "labels": ["brd-generated"],
        "priority": "Medium"
      }
      
      Rules:
      - The user story MUST follow the format: "As a [Role], I want [Action], So that [Value]"
      - Provide at least 2 acceptance criteria scenarios using Gherkin syntax
      - Technical details should be specific and actionable
      - QA notes should help testers validate the requirement
      - Set priority to "High", "Medium", or "Low" based on business criticality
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

    const ticket = JSON.parse(text);

    return NextResponse.json(ticket);
  } catch (error: any) {
    console.error("Ticket Generation Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate ticket detail" },
      { status: 500 },
    );
  }
}
