import mongoose from 'mongoose';

const { Schema } = mongoose;

// One chat between a customer and the AI. It is kept on the server, not in the browser:
// if the browser sent the history, a customer could edit it and put words in the AI's mouth.
const conversationSchema = new Schema(
  {
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Which AI's message format `messages` are in ('gemini'). No default on purpose: chats saved before
    // this field existed (in Claude's format) have none, so they are never sent to Gemini.
    format: { type: String },
    // Every message exactly as sent to and received from Gemini, as JSON text. Only ever added to,
    // never edited: Gemini's answers carry "thought signatures" that must go back unchanged.
    // Stored as text because tool inputs come from the AI and could contain keys MongoDB can't store (like "$gt").
    messages: { type: [String], default: [] },
    // How many messages the customer has sent. A chat has a limit, to keep each request small and cheap.
    customerMessages: { type: Number, default: 0 },
    // While the AI is answering, the chat is locked, so two messages can't be answered at once.
    // A time instead of true/false, so a crash can't leave it locked forever.
    lockedUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

export const Conversation = mongoose.model('Conversation', conversationSchema);
