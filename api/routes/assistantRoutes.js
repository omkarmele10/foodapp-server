const express = require("express");
const { GoogleGenAI, Type } = require("@google/genai");
const mongoose = require("mongoose");
const Menu = require("../model/Menu");
const Payment = require("../model/Payment");
const verifyToken = require("../middlewares/verifyToken");

const router = express.Router();

// Initialize once at startup to reuse connections
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const GEMINI_MODEL_NAME = process.env.GEMINI_MODEL.trim();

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

const assistantTools = [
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

const toDish = (menuItem) => ({
  _id: menuItem._id,
  name: menuItem.name,
  recipe: menuItem.recipe || "",
  category: menuItem.category || "",
  image: menuItem.image || "",
  price: menuItem.price,
});

async function searchMenu({ query = "", fallbackCategory = "", maxPrice }) {
  const menuFilters = {};
  if (Number.isFinite(maxPrice) && maxPrice > 0) {
    menuFilters.price = { $lte: maxPrice };
  }
  const terms = String(query).trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const keyword = terms.length
    ? {
        $or: ["name", "recipe", "category"].map((field) => ({
          [field]: { $regex: terms.map(escapeRegex).join("|"), $options: "i" },
        })),
      }
    : {};

  const matchingMenuItems = await Menu.find({ ...menuFilters, ...keyword })
    .select("_id name recipe category image price")
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  if (matchingMenuItems.length) {
    return { exactMatchFound: true, dishes: matchingMenuItems.map(toDish) };
  }

  if (fallbackCategory) {
    const categoryPattern = new RegExp(
      escapeRegex(String(fallbackCategory).trim()),
      "i"
    );
    const categoryMenuItems = await Menu.find({
      ...menuFilters,
      category: categoryPattern,
    })
      .select("_id name recipe category image price")
      .sort({ createdAt: -1 })
      .limit(6)
      .lean();
    if (categoryMenuItems.length) {
      return { exactMatchFound: false, dishes: categoryMenuItems.map(toDish) };
    }
  }

  const alternativeMenuItems = await Menu.find(menuFilters)
    .select("_id name recipe category image price")
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  return { exactMatchFound: false, dishes: alternativeMenuItems.map(toDish) };
}

router.post("/chat", verifyToken, async (req, res) => {
  let requestStage = "validate request";
  try {
    const userMessage =
      typeof req.body.message === "string" ? req.body.message.trim() : "";
    if (!userMessage || userMessage.length > 1000) {
      return res
        .status(400)
        .json({ message: "Enter a message under 1000 characters." });
    }

    // Fast path for direct order status questions
    if (
      /\b(order|orders)\b/i.test(userMessage) &&
      /\b(status|track|tracking|where|delivery|delivered|arrived)\b/i.test(
        userMessage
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
      const customerOrders = await Payment.find({ email: req.decoded.email })
        .select("status createdAt itemName quantity price")
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();

      if (!customerOrders.length) {
        return res.json({
          reply: "I couldn’t find any orders on your account yet.",
          dishes: [],
        });
      }

      const orderLines = customerOrders.map((customerOrder, index) => {
        const orderDate = customerOrder.createdAt
          ? new Date(customerOrder.createdAt).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Asia/Kolkata",
            })
          : "date unavailable";
        const items =
          Array.isArray(customerOrder.itemName) && customerOrder.itemName.length
            ? customerOrder.itemName.join(", ")
            : "items unavailable";
        return `${index === 0 ? "Latest order" : `Order ${index + 1}`} (${orderDate}): ${customerOrder.status || "Processing"}. Items: ${items}.`;
      });
      return res.json({ reply: orderLines.join("\n"), dishes: [] });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        message: "Assistant is not configured. Set GEMINI_API_KEY on the server.",
      });
    }

    const conversationHistory = Array.isArray(req.body.history)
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

    const conversationContents = [
      ...conversationHistory,
      { role: "user", parts: [{ text: userMessage }] },
    ];
    const generationConfig = {
      systemInstruction: SYSTEM_INSTRUCTION,
      tools: assistantTools,
      thinkingConfig: { thinkingLevel: "minimal" },
    };

    requestStage = "call Gemini";
    let response = await ai.models.generateContent({
      model: GEMINI_MODEL_NAME,
      contents: conversationContents,
      config: generationConfig,
    });

    const foundDishes = new Map();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const functionCalls = response.functionCalls || [];
      if (!functionCalls.length) break;

      const functionResponses = await Promise.all(
        functionCalls.map(async (functionCall) => {
          requestStage = `run ${functionCall.name}`;
          let functionResult;
          if (functionCall.name === "searchMenu") {
            functionResult = await searchMenu(functionCall.args || {});
            functionResult.dishes.forEach((dish) =>
              foundDishes.set(String(dish._id), dish)
            );
          } else if (functionCall.name === "checkOrderStatus") {
            if (!req.decoded?.email) {
              functionResult = { error: "User email not found in token." };
            } else {
              const customerOrders = await Payment.find({ email: req.decoded.email })
                .select("status createdAt itemName quantity price")
                .sort({ createdAt: -1 })
                .limit(5)
                .lean();
              functionResult = {
                orders: customerOrders.map((customerOrder) => ({
                  _id: customerOrder._id,
                  status: customerOrder.status || "Processing",
                  createdAt: customerOrder.createdAt,
                  itemName: customerOrder.itemName || [],
                  quantity: customerOrder.quantity,
                  price: customerOrder.price,
                })),
              };
            }
          } else {
            functionResult = { error: "Unknown tool" };
          }
          return {
            name: functionCall.name,
            response: functionResult,
            id: functionCall.id,
          };
        })
      );

      // Append model tool-call turn and user tool-response turn once cleanly
      conversationContents.push(
        response.candidates?.[0]?.content || {
          role: "model",
          parts: functionCalls.map((functionCall) => ({ functionCall })),
        }
      );
      conversationContents.push({
        role: "user",
        parts: functionResponses.map((functionResponse) => ({
          functionResponse,
        })),
      });

      requestStage = "call Gemini after tool";
      response = await ai.models.generateContent({
      model: GEMINI_MODEL_NAME,
      contents: conversationContents,
      config: generationConfig,
      });
    }

    return res.json({
      reply:
        response.text || "I could not complete that request. Please try again.",
      dishes: [...foundDishes.values()],
    });
  } catch (error) {
    console.error("Assistant chat error:", {
      stage: requestStage,
      model: GEMINI_MODEL_NAME,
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

    const errorMessage =
      statusCode === 429
        ? "Too many requests right now. Please wait a few seconds and try again."
        : requestStage === "load order status"
          ? "I couldn’t load your orders right now. Please try again shortly."
          : "The assistant service is temporarily unavailable. Please try again in a moment.";

    return res.status(statusCode).json({ message: errorMessage });
  }
});

module.exports = router;
