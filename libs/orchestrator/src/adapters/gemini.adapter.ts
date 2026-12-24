/**
 * Gemini Model Adapter
 *
 * Wraps the Google Generative AI client to satisfy the ModelAdapter interface.
 * This keeps all Gemini-specific config (safety settings, generation config)
 * isolated from the orchestrator core.
 *
 * Usage:
 *   import { GeminiAdapter } from '@governmindz/orchestrator/adapters/gemini';
 *   const adapter = new GeminiAdapter({ apiKey: process.env.GEMINI_API_KEY });
 *   const result = await runFrameworkCard({ ..., model: adapter });
 */

import type { ModelAdapter, ModelCallOptions } from "../types";

export interface GeminiAdapterOptions {
	apiKey: string;
	/** Gemini model name (default: 'gemini-1.5-pro') */
	modelName?: string;
	/** Default temperature (default: 0.4 for structured output tasks) */
	defaultTemperature?: number;
}

export class GeminiAdapter implements ModelAdapter {
	private readonly apiKey: string;
	private readonly modelName: string;
	private readonly defaultTemperature: number;

	constructor(options: GeminiAdapterOptions) {
		this.apiKey = options.apiKey;
		this.modelName = options.modelName ?? "gemini-1.5-pro";
		this.defaultTemperature = options.defaultTemperature ?? 0.4;
	}

	async complete(prompt: string, options?: ModelCallOptions): Promise<string> {
		const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.modelName)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
		const response = await fetch(endpoint, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				contents: [{ parts: [{ text: prompt }] }],
				generationConfig: {
					temperature: options?.temperature ?? this.defaultTemperature,
					maxOutputTokens: options?.maxTokens,
					responseMimeType: "application/json",
				},
			}),
		});

		if (!response.ok) {
			throw new Error(`Gemini API request failed (${response.status}): ${await response.text()}`);
		}

		const data = (await response.json()) as {
			candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
		};
		const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

		if (!text) {
			throw new Error("Gemini returned an empty response");
		}

		return text;
	}
}
