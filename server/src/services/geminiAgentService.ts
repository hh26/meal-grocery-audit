import { GoogleGenAI, type Interactions } from '@google/genai';
import type { DbClient } from '../db/dbClient.js';
import { mapChatHistoryRow, type ChatHistoryRow } from '../db/mappers.js';
import type { ChatAction, ChatMessage, ChatMutatedFlags } from '../types.js';
import { GEMINI_TOOLS, createToolExecutionContext } from './chatToolExecutor.js';
import { runOfflineChatFallback } from './offlineChatFallback.js';
import { getEffectiveApiKey } from './settingsService.js';

const MODEL_NAME = 'gemini-4-hydrogen';

const SYSTEM_INSTRUCTION = `You are OneStopMealPrep's Indian Kitchen Co-pilot.
Help everyday Indian home cooks manage their pantry (Plenty / Low / Out), shop-bucketed grocery checklist (Sabzi Mandi, Kirana, Dairy, Quick-Commerce), weekly meal plan, and Indian recipes.
Always use your tools to read or mutate the household kitchen state before answering. Keep responses concise, practical, and tailored to Indian kitchens.`;

function extractInteractionText(interaction: Interactions.Interaction): string {
  if (interaction.output_text && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }

  const steps = interaction.steps ?? [];
  const parts: string[] = [];
  for (const step of steps) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block.type === 'text' && typeof block.text === 'string') {
          parts.push(block.text);
        }
      }
    }
  }
  return parts.join('\n').trim();
}

export async function getChatHistory(
  db: DbClient,
  householdId: string
): Promise<{
  messages: ChatMessage[];
  mode: 'gemini' | 'offline';
}> {
  const rows = await db.queryAll<ChatHistoryRow>(
    'SELECT * FROM chat_history WHERE household_id = ? ORDER BY id ASC',
    [householdId]
  );
  const { source } = await getEffectiveApiKey(db, householdId);

  return {
    messages: rows.map(mapChatHistoryRow),
    mode: source !== 'none' ? 'gemini' : 'offline',
  };
}

export async function clearChatHistory(db: DbClient, householdId: string): Promise<void> {
  await db.run('DELETE FROM chat_history WHERE household_id = ?', [householdId]);
}

export async function handleChatMessage(
  db: DbClient,
  householdId: string,
  message: string
): Promise<{
  reply: ChatMessage;
  mode: 'gemini' | 'offline';
  mutated: ChatMutatedFlags;
}> {
  const trimmed = message.trim();

  await db.run(
    `INSERT INTO chat_history (household_id, role, content, actions_json, interaction_id)
     VALUES (?, 'user', ?, '[]', NULL)`,
    [householdId, trimmed]
  );

  const { apiKey } = await getEffectiveApiKey(db, householdId);

  let mode: 'gemini' | 'offline' = 'offline';
  let assistantText = '';
  let actions: ChatAction[] = [];
  let mutated: ChatMutatedFlags = {
    pantry: false,
    checklist: false,
    mealPlan: false,
    prep: false,
    recipes: false,
  };
  let interactionId: string | null = null;

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const ctx = createToolExecutionContext(db, householdId);

      const prevRow = await db.queryOne<{ interaction_id: string }>(
        `SELECT interaction_id FROM chat_history
         WHERE household_id = ? AND role = 'assistant' AND interaction_id IS NOT NULL
         ORDER BY id DESC LIMIT 1`,
        [householdId]
      );

      let interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: trimmed,
        ...(prevRow?.interaction_id
          ? { previous_interaction_id: prevRow.interaction_id }
          : {}),
        system_instruction: SYSTEM_INSTRUCTION,
        tools: GEMINI_TOOLS as unknown as Interactions.Tool[],
      });

      for (let round = 0; round < 5; round++) {
        const steps = interaction.steps ?? [];
        const functionCalls = steps.filter(
          (s): s is Interactions.FunctionCallStep => s.type === 'function_call'
        );
        if (functionCalls.length === 0) break;

        const functionResults: Interactions.FunctionResultStep[] = await Promise.all(
          functionCalls.map(async (call) => {
            const toolOutput = await ctx.executeTool(call.name, call.arguments ?? {});
            return {
              type: 'function_result',
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(toolOutput),
            };
          })
        );

        interaction = await ai.interactions.create({
          model: MODEL_NAME,
          input: functionResults,
          previous_interaction_id: interaction.id,
          system_instruction: SYSTEM_INSTRUCTION,
          tools: GEMINI_TOOLS as unknown as Interactions.Tool[],
        });
      }

      assistantText = extractInteractionText(interaction);
      actions = ctx.actions;
      mutated = ctx.mutated;
      interactionId = interaction.id ?? null;
      mode = 'gemini';

      if (!assistantText) {
        assistantText =
          actions.length > 0
            ? actions.map((a) => a.summary).join(' ')
            : 'Updated your kitchen workspace.';
      }
    } catch {
      const fallback = await runOfflineChatFallback(db, householdId, trimmed);
      assistantText = fallback.text;
      actions = fallback.actions;
      mutated = fallback.mutated;
      mode = 'offline';
      interactionId = null;
    }
  } else {
    const fallback = await runOfflineChatFallback(db, householdId, trimmed);
    assistantText = fallback.text;
    actions = fallback.actions;
    mutated = fallback.mutated;
    mode = 'offline';
  }

  const inserted = await db.queryOne<{ id: number }>(
    `INSERT INTO chat_history (household_id, role, content, actions_json, interaction_id)
     VALUES (?, 'assistant', ?, ?, ?)
     RETURNING id`,
    [householdId, assistantText, JSON.stringify(actions), interactionId]
  );

  const replyRow = await db.queryOne<ChatHistoryRow>(
    'SELECT * FROM chat_history WHERE id = ? AND household_id = ?',
    [inserted!.id, householdId]
  );

  return {
    reply: mapChatHistoryRow(replyRow!),
    mode,
    mutated,
  };
}
