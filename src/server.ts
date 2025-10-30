import {
	AngularNodeAppEngine,
	createNodeRequestHandler,
	isMainModule,
	writeResponseToNodeResponse
} from "@angular/ssr/node";

import { randomBytes } from "node:crypto";
import { extname, join } from "node:path";

import { doubleCsrf } from "csrf-csrf";

import express from "express";

import cookieParser from "cookie-parser";
import cors from "cors";

const browserDistFolder = join(import.meta.dirname, "../browser");

const app = express();
const angularApp = new AngularNodeAppEngine();

app.set("trust proxy", true);
app.disable("x-powered-by");

// Middlewares
app.use(cookieParser("SECRET_KEY"));
app.use(express.json());

const { doubleCsrfProtection, generateCsrfToken, invalidCsrfTokenError } = doubleCsrf({
	cookieName: "_Secure_T.X-CSRF-Token",
	getSecret: () => "This_is_secr3t",
	cookieOptions: {
		sameSite: "strict",
		path: "/",
		secure: false,
		httpOnly: true
	},
	size: 32,
	getSessionIdentifier: (req) => req.headers.etag || "",
	getCsrfTokenFromRequest: (req) => req.headers["x-csrf-token"] || ""
});
app.use(doubleCsrfProtection);
//@ts-expect-error
app.use((err, _, res, next) => {
	if (err == invalidCsrfTokenError) {
		return res.status(403).end();
	}
	next();
});

// APIs

app.get("/init", cors({ origin: true, methods: "GET" }), (req, res) => {
	return res.json({
		token: generateCsrfToken(req, res, {
			overwrite: true
		})
	});
});

app.post("/api/v1/data", cors({ origin: true, methods: "POST", credentials: true }), (req, res) => {
	console.log("HEADERS:", req.headers);
	return res.json({
		message: "OK"
	});
});

// Handler
app.use(
	express.static(browserDistFolder, {
		index: false,
		maxAge: "7d",
		redirect: false,
		immutable: true,
		setHeaders(res, path) {
			const ext = extname(path).trim();
			if (ext != "") {
				res.set({
					"X-Content-Type-Options": "nosniff"
				});
			}
		}
	})
);
app.use((req, res, next) => {
	const nonce = randomBytes(16).toString("base64url");

	const directives = [
		"default-src 'none'",
		"connect-src 'self'",
		`style-src 'self' 'nonce-${nonce}' 'sha256-GsQC5AaXpdCaKTyWbxBzn7nitfp0Otwn7I/zu0rUKOs=' 'sha256-ygNbJ7A6pbTGEM06O04E67arf/oeNkLHgc5chgdVA/E=' 'sha256-tw9UiZGD09wNO2pjeR2cp7jHnENyEpqM3i3LMVNaonw='`,
		`script-src 'self' 'nonce-${nonce}'`,
		"img-src data: 'self'",
		"form-action 'self'",
		"child-src 'self'",
		"manifest-src 'self'",
		"worker-src 'self'",
		"base-uri 'self'",
		"font-src 'self'",
		"frame-ancestors 'self'",
		"upgrade-insecure-requests;"
	].join("; ");

	res.set({
		"Content-Security-Policy": directives,
		"X-Content-Type-Options": "nosniff"
	});

	angularApp
		.handle(req, {
			BASE_URL: (req.headers["x-forwarded-proto"] || req.protocol) + "://" + req.headers.host,
			NONCE: nonce,
			USER_AGENT: req.headers["user-agent"] || "Unknown"
		})
		.then((ng) => {
			if (!ng) {
				return next();
			}
			if (ng.body) {
				const transformed = ng.body.pipeThrough(
					new TransformStream({
						transform(chunk, controller) {
							const html = new TextDecoder().decode(chunk);
							const modified = html
								.replace(
									/<perpus-root([^>]*)>/,
									`<perpus-root$1 ngCspNonce="${nonce}">`
								)
								.replace(
									/<(script|style)(?=\s|>)/g,
									(_, tag) => `<${tag} nonce="${nonce}"`
								);
							controller.enqueue(new TextEncoder().encode(modified));
						}
					})
				);
				const newRes = new Response(transformed, ng);
				writeResponseToNodeResponse(newRes, res);
			} else {
				next();
			}
		})
		.catch(next);
});

if (isMainModule(import.meta.url) || process.env["pm_id"]) {
	const port = Number(process.env["PORT"]) || 4000;
	app.listen(port, (err) => {
		if (err) {
			throw err;
		}
		console.log("Server listening on port", port);
	});
}

export const reqHandler = createNodeRequestHandler(app);
