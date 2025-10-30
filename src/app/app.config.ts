import {
	ApplicationConfig,
	DOCUMENT,
	inject,
	LOCALE_ID,
	provideAppInitializer,
	provideBrowserGlobalErrorListeners,
	provideZonelessChangeDetection
} from "@angular/core";
import { provideRouter } from "@angular/router";
import { provideClientHydration, withEventReplay } from "@angular/platform-browser";
import {
	HttpErrorResponse,
	HttpEvent,
	HttpHandlerFn,
	HttpRequest,
	provideHttpClient,
	withFetch,
	withInterceptors
} from "@angular/common/http";

import { routes } from "./app.routes";

import { CLIENT_TIMEZONE } from "../token";

import { catchError, EMPTY, Observable, throwError } from "rxjs";

import { TokenService } from "./token";

type KVHeaders = {
	[k: string]: string;
};

export function httpInterceptor(
	req: HttpRequest<unknown>,
	next: HttpHandlerFn
): Observable<HttpEvent<unknown>> {
	const document = inject(DOCUMENT);
	let headers: KVHeaders = {
		"User-Agent": document.defaultView?.navigator.userAgent || navigator.userAgent || "Unknown"
	};
	if (req.url.startsWith("/")) {
		const timezone = inject(CLIENT_TIMEZONE);
		const tokenSrv = inject(TokenService);
		headers = {
			...headers,
			Accept: "multipart/form-data",
			"X-CSRF-Token": tokenSrv.value(),
			"X-Timezone": timezone
		};
	}
	return next(
		req.clone({
			setHeaders: headers,
			withCredentials: req.method != "GET" && req.method != "OPTIONS" && req.method != "HEAD"
		})
	).pipe(
		catchError((err) => {
			if (err instanceof HttpErrorResponse) {
				const { hostname } = new URL(err.url || "");
				if (err.status == 0 || hostname == "127.0.0.1" || hostname == "localhost") {
					console.error("Error internal", err);
					return EMPTY;
				}
			}
			return throwError(() => err);
		})
	);
}

export const appConfig: ApplicationConfig = {
	providers: [
		{
			provide: LOCALE_ID,
			useValue: "id-ID"
		},
		provideAppInitializer(() => {
			const document = inject(DOCUMENT);
			const tokenSrv = inject(TokenService);
			const root = document.querySelector("perpus-root");
			const token = root?.getAttribute("ngCsrft")!;
			tokenSrv.set(token);
		}),
		provideBrowserGlobalErrorListeners(),
		provideZonelessChangeDetection(),
		provideRouter(routes),
		provideClientHydration(withEventReplay()),
		provideHttpClient(withFetch(), withInterceptors([httpInterceptor]))
	]
};
