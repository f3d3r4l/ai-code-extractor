import { NextRequest, NextResponse } from "next/server";
import { Version2Client } from "jira.js";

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

    const client = new Version2Client({
      host: jiraUrl,
      authentication: {
        basic: {
          email: email,
          apiToken: apiToken,
        },
      },
    });

    console.log(
      "Creating Jira issue with fields:",
      JSON.stringify(
        {
          project: { key: projectKey },
          summary,
          description: description || "",
          issuetype: { name: issuetype || "Task" },
          labels: labels && labels.length > 0 ? labels : undefined,
        },
        null,
        2,
      ),
    );

    const issue = await client.issues.createIssue({
      fields: {
        project: { key: projectKey },
        summary: summary,
        description: description || "",
        issuetype: { name: issuetype || "Task" },
        ...(labels && labels.length > 0 ? { labels } : {}),
      },
    });

    console.log("Jira issue created successfully:", (issue as any)?.key);
    return NextResponse.json(issue);
  } catch (error: any) {
    // Extract detailed error information
    const responseData = error?.response?.data;

    console.error("=== JIRA CREATION ERROR ===");
    console.error("Status:", error?.response?.status);
    console.error("Status Text:", error?.response?.statusText);
    console.error("Response Data:", JSON.stringify(responseData, null, 2));
    console.error("Error Message:", error?.message);
    console.error("=== END JIRA ERROR ===");

    let errorMessage = "Failed to create Jira ticket";

    if (responseData) {
      const parts: string[] = [];

      if (responseData.errorMessages && responseData.errorMessages.length > 0) {
        parts.push(responseData.errorMessages.join("; "));
      }

      if (responseData.errors && Object.keys(responseData.errors).length > 0) {
        Object.entries(responseData.errors).forEach(([field, msg]) => {
          parts.push(`${field}: ${msg}`);
        });
      }

      if (parts.length > 0) {
        errorMessage = parts.join(" | ");
      }
    } else if (error?.message) {
      errorMessage = error.message;
    }

    return NextResponse.json(
      { error: errorMessage },
      { status: error?.response?.status || 500 },
    );
  }
}
