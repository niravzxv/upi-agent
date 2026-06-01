import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import OpenAI from "openai";
import "dotenv/config";

async function main() {
    // 1. launch your upi-mcp server as a subprocess
    const transport = new StdioClientTransport({
        command: "npx",
        args: ["-y", "upi-mcp"],
    });

    // 2. create the client and connect to it
    const client = new Client({ name: "upi-agent", version: "0.1.0" });
    await client.connect(transport);
    console.error("1️⃣ connected");

    const result = await client.listTools();
    console.error("2️⃣ got tools:", result.tools.map((t) => t.name));

    console.error("3️⃣ key loaded?", !!process.env.GROQ_API_KEY);

    const llm = new OpenAI({
        apiKey: process.env.GROQ_API_KEY,
        baseURL: "https://api.groq.com/openai/v1",
    });

    const aiTools = result.tools.map((t) => ({
        type: "function" as const,
        function: {
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
        },
    }));

    // the conversation, starting with your request
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
        { role: "user", content: "Make a UPI link to pay rahul@oksbi ₹1500" },
    ];

    // 🔁 the agent loop
    while (true) {
        console.error("4️⃣ asking AI...");
        const response = await llm.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            messages,
            tools: aiTools,
            temperature: 0
        });
        console.error("5️⃣ AI replied");

        const aiMessage = response.choices[0].message;
        console.error("6️⃣", JSON.stringify(aiMessage, null, 2));
        messages.push(aiMessage);

        // no tool wanted? -> final answer
        if (!aiMessage.tool_calls) {
            console.log("\n🤖", aiMessage.content);
            break;
        }

        // run each tool the AI asked for
        for (const call of aiMessage.tool_calls) {
            if (call.type !== "function") continue;
            console.error("🔧 calling tool:", call.function.name);
            const args = JSON.parse(call.function.arguments);
            const toolResult = await client.callTool({
                name: call.function.name,
                arguments: args,
            });
            messages.push({
                role: "tool",
                tool_call_id: call.id,
                content: JSON.stringify(toolResult.content),
            });
        }
    }
}

main().catch((err) => { console.error(err); process.exit(1); });