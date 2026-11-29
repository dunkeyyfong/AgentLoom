// @agentloom/nodes-core — core nodes of node-catalog.md (M1 rows), built with @agentloom/sdk.

import type { NodeDefinition } from "@agentloom/sdk";
import { aiClassify } from "./ai/classify/index.js";
import { aiExtract } from "./ai/extract/index.js";
import { aiPrompt } from "./ai/prompt/index.js";
import { aiRewrite } from "./ai/rewrite/index.js";
import { aiSummarize } from "./ai/summarize/index.js";
import { aiTranslate } from "./ai/translate/index.js";
import { dataTemplate } from "./data/template/index.js";
import { fileSave } from "./file/save/index.js";
import { inputFile } from "./input/file/index.js";
import { inputText } from "./input/text/index.js";
import { inputUrl } from "./input/url/index.js";
import { logicIf } from "./logic/if/index.js";
import { logicSwitch } from "./logic/switch/index.js";
import { outputReturn } from "./output/return/index.js";
import { triggerManual } from "./trigger/manual/index.js";

export {
  aiClassify,
  aiExtract,
  aiPrompt,
  aiRewrite,
  aiSummarize,
  aiTranslate,
  dataTemplate,
  fileSave,
  inputFile,
  inputText,
  inputUrl,
  logicIf,
  logicSwitch,
  outputReturn,
  triggerManual,
};

/** Every core node of the current milestone, in palette order. */
export const CORE_NODES: readonly NodeDefinition[] = [
  triggerManual,
  inputText,
  inputFile,
  inputUrl,
  aiPrompt,
  aiSummarize,
  aiRewrite,
  aiTranslate,
  aiExtract,
  aiClassify,
  logicIf,
  logicSwitch,
  dataTemplate,
  fileSave,
  outputReturn,
];
