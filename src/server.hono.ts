import { AngularAppEngine, createRequestHandler } from "@angular/ssr";
import { isMainModule } from "@angular/ssr/node";

import { Hono } from "hono";
import { every } from "hono/combine";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { zValidator } from "@hono/zod-validator";

import { createHmac, randomBytes } from "node:crypto";
import { join } from "node:path";

import dotenv from "dotenv";
import z from "zod";

type Var = {
	BASE_URL: string;
	CSRFT: string;
	NONCE: string;
};

dotenv.config();

const schema = z.object({
	name: z.string().startsWith("L")
});

const CSRF_COOKIE_NAME =
	process.env["PROTOCOL"] === "https" ? "__Secure-X.CSRF-Token" : "_X.CSRF-Token";
const CSRF_HEADER_NAME = "X-CSRF-Token";
const BASE_URL = process.env["PROTOCOL"] + "://" + process.env["DOMAIN"];
const SALT = process.env["SALT"]!;

function generateSecret() {
	return randomBytes(64).toString("base64url");
}

function generateToken(secret: string) {
	return createHmac("sha256", secret).update(SALT).digest("base64url");
}

const app = new Hono<{ Variables: Var }>();

app.use(compress());

app.use(async (c, next) => {
	c.set("BASE_URL", BASE_URL);
	c.set("NONCE", randomBytes(16).toString("base64url"));
	await next();
});

const csrfTokenProtection = createMiddleware<{ Variables: Var }>(async (c, next) => {
	let secret = getCookie(c, CSRF_COOKIE_NAME);
	if (!secret) {
		secret = generateSecret();
		setCookie(c, CSRF_COOKIE_NAME, secret, {
			httpOnly: true,
			path: "/",
			secure: false,
			sameSite: "Strict",
			maxAge: 1800
		});
	}

	const token = generateToken(secret);
	c.set("CSRFT", token);

	const method = c.req.method;
	if (method == "GET" || method == "HEAD" || method == "OPTIONS") {
		return next();
	}

	const tokenFromHeader = c.req.header(CSRF_HEADER_NAME);
	if (!tokenFromHeader || tokenFromHeader != token) {
		throw new HTTPException(403, {
			cause: "CSRF"
		});
	}

	await next();
});

app.use(csrfTokenProtection);

const apiProtection = (method = "POST") => {
	return createMiddleware<{ Variables: Var }>((c, next) => {
		return every(
			cors({
				origin: c.get("BASE_URL"),
				allowMethods: [method],
				credentials: true
			}),
			csrf()
		)(c, next);
	});
};

app.post("/api/v1/*", async (c, next) => {
	c.res.headers.set("Accept", "multipart/form-data");
	await next();
});

app.post(
	"/api/v1/data",
	apiProtection(),
	zValidator("form", schema, (res) => {
		if (!res.success) {
			throw new HTTPException(400, {
				message: res.error.message,
				cause: res.error.issues
			});
		}
	}),
	async (c) => {
		const body = await c.req.formData();

		const name = body.get("name");
		const tz = c.req.header("X-Timezone");
		console.log("Name:", name);
		console.log("Timezone:", tz);

		return c.json({
			message: "OK!",
			ms: Date.now()
		});
	}
);

app.use(
	"*",
	serveStatic({
		root: join(import.meta.dirname, "../browser"),
		onFound: (_, c) => {
			c.header(
				"Cache-Control",
				"public, max-age=604800, stale-while-revalidate=3600, immutable"
			);
			c.header("X-Content-Type-Options", "nosniff");
		}
	})
);

app.use("*", async (c, next) => {
	const angularApp = new AngularAppEngine();
	const response = await angularApp.handle(c.req.raw);
	if (response) {
		const text = await response.text();
		const content = text
			.replace(
				/<perpus-root([^>]*)>/,
				`<perpus-root$1 ngCspNonce="${c.get("NONCE")}" ngCsrft="${c.get("CSRFT")}">`
			)
			.replace(/<(script|style)(?=\s|>)/g, (_, tag) => `<${tag} nonce="${c.get("NONCE")}"`);

		const directives = [
			"default-src 'none'",
			"connect-src 'self'",
			`style-src 'self' 'nonce-${c.get("NONCE")}' 'sha256-GsQC5AaXpdCaKTyWbxBzn7nitfp0Otwn7I/zu0rUKOs=' 'sha256-ygNbJ7A6pbTGEM06O04E67arf/oeNkLHgc5chgdVA/E=' 'sha256-tw9UiZGD09wNO2pjeR2cp7jHnENyEpqM3i3LMVNaonw='`,
			`script-src 'self' 'nonce-${c.get("NONCE")}'`,
			"img-src data: 'self'",
			"form-action 'self'",
			"child-src 'self'",
			"manifest-src 'self'",
			"worker-src 'self'",
			"base-uri 'self'",
			"font-src 'self'",
			"frame-ancestors 'self'",
			"upgrade-insecure-requests;"
		];

		const headers = new Headers(response.headers);
		headers.set(
			"Cache-Control",
			"public, max-age=604800, stale-while-revalidate=3600, immutable"
		);
		headers.set("Content-Security-Policy", directives.join("; "));
		headers.set("Referrer-Policy", "no-referrer");
		headers.set("X-Content-Type-Options", "nosniff");
		headers.set("X-Frame-Options", "DENY");

		return new Response(content, {
			statusText: response.statusText,
			status: response.status,
			headers
		});
	}
	return next();
});

app.notFound(() => {
	return new Response(null, {
		status: 404
	});
});

app.onError((err, c) => {
	if (err instanceof HTTPException) {
		switch (err.status) {
			case 400: {
				c.status(400);
				return c.json({
					message: err.message,
					issues: err.cause,
					ms: Date.now()
				});
			}
			case 403: {
				return new Response(null, {
					status: 403
				});
			}
			default: {
				c.status(err.status);
				return c.json({
					message: err.message,
					issues: [],
					ms: Date.now()
				});
			}
		}
	}
	return new Response(null, {
		status: 500
	});
});

if (isMainModule(import.meta.url)) {
	const port = Number(process.env["PORT"] || 4000);
	serve(
		{
			fetch: app.fetch,
			hostname: process.env["HOST"],
			port
		},
		(info) => {
			const addr = `http://${info.address}:${info.port}`;
			console.log(">>> Server listening on", addr);
		}
	);
}

export const reqHandler = createRequestHandler(app.fetch);
