import type { NodeTypeRef, PortType } from "@agentloom/schema";

/** node-catalog "Converter suggestions": the node to put between two incompatible ports. */
const CONVERTERS: Partial<Record<`${PortType}->${PortType}`, NodeTypeRef>> = {
  "video->audio": "video.extract_audio@1",
  "audio->subtitles": "audio.transcribe@1",
  "audio->text": "audio.transcribe@1",
  "subtitles->audio": "audio.speak@1",
  "text->image": "image.generate@1",
  "file->list<json>": "data.csv_read@1",
  "json->text": "data.template@1",
};

export function suggestConverter(from: PortType, to: PortType): NodeTypeRef | undefined {
  return CONVERTERS[`${from}->${to}`];
}
