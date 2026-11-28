---
title: Core concepts
description: Workflow, node, port, run and provider in two minutes.
---

| Concept        | Meaning                                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Workflow**   | A JSON file describing steps and how they connect. Easy to share and keep in Git.                                                                                    |
| **Node**       | One step with one job: fetch a page, ask an AI, translate subtitles, save a file. Each node type has a versioned name such as `ai.generate@1`.                       |
| **Port**       | A typed input or output of a node (`text`, `image`, `audio`, `video`, `subtitles`, `file`, `json`, `any`, or lists of them). Only compatible ports can be connected. |
| **Edge**       | A connection from an output port to an input port.                                                                                                                   |
| **Expression** | `{{ inputs.topic }}` or `{{ nodes.fetch.output.text \| truncate(100) }}` inside a prompt or setting, filled in when the node runs.                                   |
| **Run**        | One execution of a workflow. Nodes run one at a time in order; if one fails you can re-run from that node instead of starting over.                                  |
| **Provider**   | Where an AI node gets its model: an API key, a gateway (OpenRouter, LiteLLM), a local model, or a logged-in CLI agent. Written as `providerId:model`.                |

The full glossary and the contracts behind these concepts are in the repository: [`docs/GLOSSARY.md`](https://github.com/dunkeyyfong/AgentLoom/blob/main/docs/GLOSSARY.md) and [`docs/specs/`](https://github.com/dunkeyyfong/AgentLoom/tree/main/docs/specs).
