import { Component, ElementRef, inject, OnInit, Renderer2 } from "@angular/core";
import { RouterOutlet } from "@angular/router";

@Component({
	selector: "perpus-root",
	templateUrl: "./app.html",
	styleUrl: "./app.css",
	standalone: true,
	imports: [RouterOutlet]
})
export class App implements OnInit {
	private readonly elementRef = inject(ElementRef);
	private readonly renderer2 = inject(Renderer2);

	ngOnInit(): void {
		this.renderer2.removeAttribute(this.elementRef.nativeElement, "ngCsrft");
	}
}
