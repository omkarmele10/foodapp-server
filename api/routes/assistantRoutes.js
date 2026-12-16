const express = require("express");
const { GoogleGenAI, Type } = require("@google/genai");
const mongoose = require("mongoose");
const Menu = require("../model/Menu");
const Payment = require("../model/Payment");
const verifyToken = require("../middlewares/verifyToken");

const router = express.Router();

// Initialize once at startup to reuse connections
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL_NAME = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();

const SYSTEM_INSTRUCTION = `You are the official food ordering and customer support assistant for this restaurant/food delivery website.

### STRICT SCOPE & FALLBACK RULE
You must ONLY answer questions directly related to:
1. Our food menu, dishes, ingredients, categories, recommendations, and prices.
2. The signed-in customer's orders, order history, and delivery status.
3. Our store policies (cancellations, refunds, delivery fees, and customer support).

If the user asks ANY unrelated or unnecessary question (e.g., general knowledge, coding, math, weather, politics, jokes, recipes to cook at home, or other businesses), DO NOT answer it. Instead, reply strictly with this fallback message:
"I can only help you with our food menu, your orders, and our store policies. How can I assist you with your food order today?"

### OPERATIONAL RULES
- Keep replies concise, polite, and include dish prices in ₹.
- Always call \`searchMenu\` for any food, dish, or recommendation query. Never invent dishes or prices; all menu facts must come strictly from tool results.
- Always call \`checkOrderStatus\` for any order tracking or past order query.
- If \`exactMatchFound\` is false, politely mention that the requested dish is unavailable right now and suggest the returned alternatives from \`dishes\`.
- Answer policy questions strictly using these facts:
  - **Cancellation:** Orders can be canceled within 2 minutes of placing, or before the status changes to "Preparing".
  - **Refunds:** Perishable food items cannot be returned. Full refunds are issued for missing, spoiled, or wrong items reported within 2 hours of delivery with a photo.
  - **Delivery:** Free delivery on orders above ₹299; ₹30 flat fee otherwise.
  - **Support:** Contact support@foodapp.com for urgent refund claims.`;

const tools = [
  {
    functionDeclarations: [
      {
        name: "searchMenu",
        description:
          "Search the live food menu, using a category and budget to find alternatives if needed.",
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: { type: Type.STRING },
            fallbackCategory: { type: Type.STRING },
            maxPrice: { type: Type.NUMBER },
          },
          required: ["query"],
        },
      },
      {
        name: "checkOrderStatus",
        description:
          "Get the signed-in customer’s latest orders and their current status.",
        parameters: { type: Type.OBJECT, properties: {} },
      },
    ],
  },
];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toDish = (item) => ({
  _id: item._id,
  name: item.name,
  recipe: item.recipe || "",
  category: item.category || "",
  image: item.image || "",
  price: item.price,
});

async function searchMenu({ query = "", fallbackCategory = "", maxPrice }) {
  const filters = {};
  if (Number.isFinite(maxPrice) && maxPrice > 0) {
    filters.price = { $lte: maxPrice };
  }
  const terms = String(query).trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const keyword = terms.length
    ? {
        $or: ["name", "recipe", "category"].map((field) => ({
          [field]: { $regex: terms.map(escapeRegex).join("|"), $options: "i" },
        })),
      }
    : {};

  const exact = await Menu.find({ ...filters, ...keyword })
    .select("_id name recipe category image price")
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  if (exact.length) return { exactMatchFound: true, dishes: exact.map(toDish) };

  if (fallbackCategory) {
    const categoryPattern = new RegExp(
      escapeRegex(String(fallbackCategory).trim()),
      "i"
    );
    const categoryItems = await Menu.find({
      ...filters,
      category: categoryPattern,
    })
      .select("_id name recipe category image price")
      .sort({ createdAt: -1 })
      .limit(6)
      .lean();
    if (categoryItems.length) {
      return { exactMatchFound: false, dishes: categoryItems.map(toDish) };
    }
  }

  const alternatives = await Menu.find(filters)
    .select("_id name recipe category image price")
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  return { exactMatchFound: false, dishes: alternatives.map(toDish) };
}

router.post("/chat", verifyToken, async (req, res) => {
  let requestStage = "validate request";
  try {
    const message =
      typeof req.body.message === "string" ? req.body.message.trim() : "";
    if (!message || message.length > 1000) {
      return res
        .status(400)
        .json({ message: "Enter a message under 1000 characters." });
    }

    // Fast path for direct order status questions
    if (
      /\b(order|orders)\b/i.test(message) &&
      /\b(status|track|tracking|where|delivery|delivered|arrived)\b/i.test(
        message
      )
    ) {
      requestStage = "load order status";
      if (!req.decoded?.email) {
        return res
          .status(401)
          .json({ message: "Please sign in again to check your orders." });
      }
      if (mongoose.connection.readyState !== 1) {
        console.error("Order status unavailable: MongoDB is not connected", {
          readyState: mongoose.connection.readyState,
        });
        return res.status(503).json({
          message:
            "Your orders are temporarily unreachable because the database is reconnecting. Please try again shortly.",
        });
      }
      const orders = await Payment.find({ email: req.decoded.email })
        .select("status createdAt itemName quantity price")
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();

      if (!orders.length) {
        return res.json({
          reply: "I couldn’t find any orders on your account yet.",
          dishes: [],
        });
      }

      const orderLines = orders.map((order, index) => {
        const orderDate = order.createdAt
          ? new Date(order.createdAt).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Asia/Kolkata",
            })
          : "date unavailable";
        const items =
          Array.isArray(order.itemName) && order.itemName.length
            ? order.itemName.join(", ")
            : "items unavailable";
        return `${index === 0 ? "Latest order" : `Order ${index + 1}`} (${orderDate}): ${order.status || "Processing"}. Items: ${items}.`;
      });
      return res.json({ reply: orderLines.join("\n"), dishes: [] });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        message: "Assistant is not configured. Set GEMINI_API_KEY on the server.",
      });
    }

    const history = Array.isArray(req.body.history)
      ? req.body.history
          .slice(-6)
          .filter(
            (entry) =>
              ["user", "model"].includes(entry.role) &&
              typeof entry.text === "string" &&
              entry.text.trim()
          )
          .map((entry) => ({
            role: entry.role,
            parts: [{ text: entry.text.trim().slice(0, 1000) }],
          }))
      : [];

    const contents = [...history, { role: "user", parts: [{ text: message }] }];
    const generateConfig = {
      systemInstruction: SYSTEM_INSTRUCTION,
      tools,
      thinkingConfig: { thinkingLevel: "minimal" },
    };

    requestStage = "call Gemini";
    let response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents,
      config: generateConfig,
    });

    const dishes = new Map();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const calls = response.functionCalls || [];
      if (!calls.length) break;

      const functionResponses = await Promise.all(
        calls.map(async (call) => {
          requestStage = `run ${call.name}`;
          let result;
          if (call.name === "searchMenu") {
            result = await searchMenu(call.args || {});
            result.dishes.forEach((dish) => dishes.set(String(dish._id), dish));
          } else if (call.name === "checkOrderStatus") {
            if (!req.decoded?.email) {
              result = { error: "User email not found in token." };
            } else {
              const orders = await Payment.find({ email: req.decoded.email })
                .select("status createdAt itemName quantity price")
                .sort({ createdAt: -1 })
                .limit(5)
                .lean();
              result = {
                orders: orders.map((order) => ({
                  _id: order._id,
                  status: order.status || "Processing",
                  createdAt: order.createdAt,
                  itemName: order.itemName || [],
                  quantity: order.quantity,
                  price: order.price,
                })),
              };
            }
          } else {
            result = { error: "Unknown tool" };
          }
          return {
            name: call.name,
            response: result,
            id: call.id,
          };
        })
      );

      // Append model tool-call turn and user tool-response turn once cleanly
      contents.push(
        response.candidates?.[0]?.content || {
          role: "model",
          parts: calls.map((call) => ({ functionCall: call })),
        }
      );
      contents.push({
        role: "user",
        parts: functionResponses.map((functionResponse) => ({
          functionResponse,
        })),
      });

      requestStage = "call Gemini after tool";
      response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: generateConfig,
      });
    }

    return res.json({
      reply:
        response.text || "I could not complete that request. Please try again.",
      dishes: [...dishes.values()],
    });
  } catch (error) {
    console.error("Assistant chat error:", {
      stage: requestStage,
      model: MODEL_NAME,
      message: error.message,
      status: error.status || error.statusCode,
      code: error.code,
    });

    const statusCode =
      error.status === 429 || error.statusCode === 429
        ? 429
        : requestStage === "load order status"
          ? 503
          : 502;

    const message =
      statusCode === 429
        ? "Too many requests right now. Please wait a few seconds and try again."
        : requestStage === "load order status"
          ? "I couldn’t load your orders right now. Please try again shortly."
          : "The assistant service is temporarily unavailable. Please try again in a moment.";

    return res.status(statusCode).json({ message });
  }
});

module.exports = router;