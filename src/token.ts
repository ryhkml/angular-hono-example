import { InjectionToken } from "@angular/core";

export const CLIENT_TIMEZONE = new InjectionToken<string>("Get client timezone", {
	providedIn: "root",
	factory() {
		try {
			const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
			if (tz) {
				return tz;
			}
			return "UTC";
		} catch (_) {
			return "UTC";
		}
	}
});
