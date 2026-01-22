import { NextRequest, NextResponse } from "next/server";
import { Version3Client } from "jira.js";

export async function POST(request: NextRequest) {
  try {
    const {
      jiraUrl,
      email,
      apiToken,
      projectKey,
      summary,
      description,
      issuetype,
      labels,
    } = await request.json();

    if (!jiraUrl || !email || !apiToken || !projectKey || !summary) {
      return NextResponse.json(
        { error: "Missing required Jira configuration or ticket data" },
        { status: 400 },
      );
    }

    const client = new Version3Client({
      host: jiraUrl,
      authentication: {
        basic: {
          email: email,
          apiToken: apiToken,
        },
      },
    });

    const issue = await client.issues.createIssue({
      fields: {
        project: {
          key: projectKey,
        },
        summary: summary,
        description: description,
        issuetype: {
          name: issuetype || "Task",
        },
        labels: labels || [],
      },
    });

    return NextResponse.json(issue);
  } catch (error: any) {
    console.error("Jira Creation Error:", error);
    // Determine if it's a Jira client error which often has robust response data
    const errorMessage =
      error?.response?.data?.errorMessages?.join(", ") ||
      JSON.stringify(error?.response?.data?.errors) ||
      error.message ||
      "Failed to create Jira ticket";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
