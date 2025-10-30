import { CommonModule } from "@angular/common";
import { HttpClient } from "@angular/common/http";
import { Component, inject, OnInit } from "@angular/core";
import { debounceTime } from "rxjs";

@Component({
	selector: "perpus-home",
	templateUrl: "./home.html",
	styleUrl: "./home.css",
	standalone: true,
	imports: [CommonModule]
})
export class Home implements OnInit {
	private readonly http = inject(HttpClient);

	ngOnInit(): void {}

	send() {
		const form = new FormData();
		form.append("name", "Chika");
		this.http.post("/api/v1/data", form).pipe(debounceTime(1000)).subscribe(console.log);
	}
}
