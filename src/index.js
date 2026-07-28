// MCP Server: SEO Analyzer
// Analyzes any URL for SEO issues - meta tags, headers, images, schema, performance

export default {
  async fetch(request, env) {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "Content-Type" };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method === "GET") return new Response(JSON.stringify({ name: "mcp-seo", version: "1.0.0", tools: ["analyze_seo", "analyze_competitor"] }), { headers: { ...cors, "content-type": "application/json" } });

    const body = await request.json().catch(() => ({}));
    const { method, params } = body;

    if (method === "tools/list") {
      return new Response(JSON.stringify({
        tools: [
          { name: "analyze_seo", description: "Analyze any URL for SEO issues and recommendations", inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] } },
          { name: "analyze_competitor", description: "Compare SEO of two URLs side by side", inputSchema: { type: "object", properties: { url1: { type: "string" }, url2: { type: "string" } }, required: ["url1", "url2"] } }
        ]
      }), { headers: { ...cors, "content-type": "application/json" } });
    }

    if (method === "tools/call") {
      const { name, arguments: args } = params || {};
      const key = env.OPENCODE_API_KEY;
      
      async function analyze(url) {
        const page = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; SEO-Bot/1.0)" } });
        const html = await page.text();
        const text = html.replace(/<script[^>]*>.*?<\/script>/gs, '').replace(/<style[^>]*>.*?<\/style>/gs, '');
        
        const title = (text.match(/<title[^>]*>([^<]+)/) || [,''])[1].trim();
        const desc = (text.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)/i) || [,''])[1];
        const h1 = [...text.matchAll(/<h1[^>]*>([^<]+)<\/h1>/gi)].map(m => m[1].trim());
        const h2 = [...text.matchAll(/<h2[^>]*>([^<]+)<\/h2>/gi)].map(m => m[1].trim());
        const imgs = [...text.matchAll(/<img[^>]+src=["']([^"']+)/gi)].length;
        const alts = [...text.matchAll(/<img[^>]+alt=["']([^"']+)/gi)].filter(m => m[1]).length;
        const hasSchema = html.includes('"@context"') || html.includes('application/ld+json');
        const hasOG = html.includes('og:title');
        const hasCanonical = html.includes('rel="canonical"');
        const hasHreflang = html.includes('hreflang=');
        const hasViewport = html.includes('name="viewport"');
        const hasRobots = html.includes('name="robots"');
        const sizeKB = Math.round(new TextEncoder().encode(html).length / 1024);

        const issues = [];
        if (!title) issues.push({ severity: "🔴", issue: "Missing <title> tag", fix: "Add a unique title tag (50-60 chars)" });
        else if (title.length > 60) issues.push({ severity: "🟡", issue: `Title too long (${title.length} chars)`, fix: "Keep under 60 characters" });
        if (!desc) issues.push({ severity: "🔴", issue: "Missing meta description", fix: "Add a 150-160 char description" });
        if (h1.length === 0) issues.push({ severity: "🔴", issue: "Missing H1 tag", fix: "Add one H1 with primary keyword" });
        if (h1.length > 1) issues.push({ severity: "🟡", issue: `${h1.length} H1 tags`, fix: "Use only one H1" });
        if (h2.length < 2) issues.push({ severity: "🟡", issue: `Only ${h2.length} H2 tags`, fix: "Add more H2s with secondary keywords" });
        if (!hasOG) issues.push({ severity: "🟡", issue: "Missing Open Graph tags", fix: "Add og:title, og:description, og:image" });
        if (!hasSchema) issues.push({ severity: "🟡", issue: "No Schema.org markup", fix: "Add JSON-LD structured data" });
        if (!hasCanonical) issues.push({ severity: "🟡", issue: "Missing canonical tag", fix: "Add rel=canonical" });
        if (!hasViewport) issues.push({ severity: "🔴", issue: "Missing viewport meta tag", fix: "Add viewport meta for mobile" });
        if (imgs > 0 && alts < imgs) issues.push({ severity: "🟡", issue: `${imgs - alts} images missing alt text`, fix: "Add descriptive alt text to all images" });
        if (sizeKB > 500) issues.push({ severity: "🟡", issue: `Page size: ${sizeKB}KB`, fix: "Optimize images, enable compression" });

        const score = Math.max(0, 100 - issues.filter(i => i.severity === "🔴").length * 15 - issues.filter(i => i.severity === "🟡").length * 5);
        return { url, title, description: desc, score, issues: issues.sort((a,b) => b.severity.localeCompare(a.severity)), headers: { server: page.headers.get("server") || "?", cached: page.headers.get("cf-cache-status") || "?" }, stats: { h1: h1.length, h2: h2.length, images: imgs, altTexts: alts, schema: hasSchema, og: hasOG, sizeKB } };
      }

      try {
        if (name === "analyze_seo") {
          const result = await analyze(args.url);
          return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(result, null, 2) }] }), { headers: { ...cors, "content-type": "application/json" } });
        }
        if (name === "analyze_competitor") {
          const [r1, r2] = await Promise.all([analyze(args.url1), analyze(args.url2)]);
          const comparison = { site1: r1, site2: r2, winner: r1.score > r2.score ? args.url1 : args.url2, scoreDiff: Math.abs(r1.score - r2.score) };
          return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(comparison, null, 2) }] }), { headers: { ...cors, "content-type": "application/json" } });
        }
        return new Response(JSON.stringify({ error: "Unknown tool" }), { status: 400, headers: cors });
      } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: cors });
      }
    }
    return new Response("MCP SEO Analyzer\n", { headers: cors });
  }
};
