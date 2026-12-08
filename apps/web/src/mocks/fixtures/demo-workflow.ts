import type { Workflow } from "@agentloom/schema";

/** `demo`: Input → Ask AI → Save file, the M1 exit-gate workflow (§21.4). */
export const demoWorkflow: Workflow = {
  schemaVersion: "1.0",
  id: "demo",
  name: "Hỏi AI rồi lưu",
  mode: "sequential",
  inputs: [{ key: "topic", type: "text" }],
  vars: {},
  nodes: [
    {
      id: "input",
      type: "input.text@1",
      label: "Nhập chữ",
      position: { x: 0, y: 0 },
      config: { value: "Giải thích {{ inputs.topic }}" },
    },
    {
      id: "ask",
      type: "ai.prompt@1",
      label: "Hỏi AI",
      position: { x: 336, y: 0 },
      config: { prompt: "" },
    },
    {
      id: "save",
      type: "file.save@1",
      label: "Lưu tệp",
      position: { x: 672, y: 0 },
      config: { name: "answer.txt" },
    },
  ],
  edges: [
    { id: "e1", source: "input", sourcePort: "text", target: "ask", targetPort: "text" },
    { id: "e2", source: "ask", sourcePort: "text", target: "save", targetPort: "content" },
  ],
};
