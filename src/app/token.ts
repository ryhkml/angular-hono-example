import { Injectable, signal } from "@angular/core";

@Injectable({
	providedIn: "root"
})
export class TokenService {
	private readonly state = signal("");

	set(token: string) {
		this.state.set(token);
	}

	update(token: string) {
		this.state.update(() => token);
	}

	value() {
		return this.state();
	}
}
