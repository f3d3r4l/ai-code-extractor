import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const targetPath = searchParams.get("path");
  const action = searchParams.get("action");

  if (!targetPath) {
    return NextResponse.json({ error: "Path is required" }, { status: 400 });
  }

  try {
    const stats = await fs.stat(targetPath);

    if (action === "read") {
      if (!stats.isFile()) {
        return NextResponse.json(
          { error: "Path is not a file" },
          { status: 400 },
        );
      }
      const content = await fs.readFile(targetPath, "utf-8");
      return NextResponse.json({ content });
    }

    // Default action: list directory
    if (!stats.isDirectory()) {
      return NextResponse.json(
        { error: "Path is not a directory" },
        { status: 400 },
      );
    }

    const items = await fs.readdir(targetPath, { withFileTypes: true });

    const fileList = items.map((item) => ({
      name: item.name,
      isDirectory: item.isDirectory(),
      path: path.join(targetPath, item.name),
    }));

    // Sort: directories first, then files
    fileList.sort((a, b) => {
      if (a.isDirectory === b.isDirectory) {
        return a.name.localeCompare(b.name);
      }
      return a.isDirectory ? -1 : 1;
    });

    return NextResponse.json({ files: fileList });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to access path" },
      { status: 500 },
    );
  }
}
