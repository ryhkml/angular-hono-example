import { Component, inject, OnInit, RESPONSE_INIT } from "@angular/core";
import { Router } from "@angular/router";

@Component({
	selector: "perpus-error",
	templateUrl: "./error.html",
	styleUrl: "./error.css",
	standalone: true
})
export class Error implements OnInit {
	path = "";

	private readonly router = inject(Router);
	private readonly response = inject(RESPONSE_INIT);

	constructor() {
		if (!this.response) {
			return;
		}
		this.response.status = 404;
	}

	ngOnInit() {
		this.path = this.router.url;
	}
}
