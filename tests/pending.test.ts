import assert from "node:assert/strict";
import { test } from "node:test";
import { inputAppends } from "../src/core/input-events.ts";
import { pendingQuestionOf, newAnswerResult, newUserMessage, type LhMessage } from "../src/core/native-messages.ts";
import { findPendingToolCall } from "../src/core/pending.ts";
import { projectView, type LiveTurnState } from "../src/core/view.ts";

type Assistant = Extract<LhMessage, { role: "assistant" }>;

function assistant(id: string, content: Assistant["content"]): Assistant {
	return {
		id, role: "assistant", content, api: "openai-responses", provider: "openai", model: "test",
		stopReason: "stop", timestamp: 0,
		usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
	};
}

function question(id: string) {
	return { type: "toolCall" as const, id, name: "ask_user_question", arguments: {
		question: "Does this plan match what you want?", options: [{ label: "Proceed", value: "proceed" }, { label: "Revise", value: "revise" }],
	} };
}

function pending(messages: LhMessage[], live?: LiveTurnState) {
	return findPendingToolCall(projectView(messages, live), pendingQuestionOf(messages));
}

const answer = {
	kind: "ask" as const, questionText: "Does this plan match what you want?",
	dontKnow: false, answers: [], text: "Proceed", answeredAt: "2026-10-29T00:00:00.000Z",
};

test("the plan question stops owning the dock after a newer assistant reply", () => {
	const messages: LhMessage[] = [assistant("plan", [question("approval")])];
	assert.equal(pending(messages)?.toolCallId, "approval");
	messages.push(newUserMessage("What am I supposed to do now?"));
	messages.push(assistant("reply", [{ type: "text", text: "Say start to begin." }]));
	// This was the saved Linalg sequence: the dock offered a question
	// whose answer the server refused. The record stays untouched.
	assert.throws(() => inputAppends({ messages }, {
		type: "answer", toolCallId: "approval", answer,
	}), /answer input targets no pending question call/);
	assert.equal(pending(messages), null);
});

test("a newer assistant reply retires an older question within one view group", () => {
	const messages = [assistant("plan", [question("old")]), assistant("reply", [{ type: "text", text: "Continue." }])];
	assert.equal(projectView(messages).length, 1);
	assert.equal(pending(messages), null);
});

test("a newer question wins over an older unanswered question in the same group", () => {
	const messages = [assistant("plan", [question("old")]), assistant("followup", [question("current")])];
	assert.equal(projectView(messages).length, 1);
	assert.equal(pending(messages)?.toolCallId, "current");
});

test("parallel questions advance in server order and never revive older questions", () => {
	const messages: LhMessage[] = [
		assistant("old-plan", [question("old")]),
		assistant("plan", [question("first"), question("second")]),
	];
	for (const id of ["first", "second"]) {
		assert.equal(pending(messages)?.toolCallId, id);
		messages.push(...inputAppends({ messages }, { type: "answer", toolCallId: id, answer }));
	}
	assert.equal(pending(messages), null);
});

test("streaming and invalid questions stay hidden until a clean execution", () => {
	const messages: LhMessage[] = [assistant("plan", [question("approval")])];
	const live: LiveTurnState = { executions: new Map(), inFlight: true, streamingIds: new Set(["plan"]) };
	assert.equal(pending(messages, live), null);
	assert.equal(pending(messages, { ...live, executions: new Map([["approval", { isError: true, errorText: "Invalid input" }]]) }), null);
	assert.equal(pending(messages, { ...live, executions: new Map([["approval", { isError: false }]]) })?.toolCallId, "approval");
	messages.push(newAnswerResult("approval", "ask_user_question", answer));
	assert.equal(pending(messages, live), null);
});
