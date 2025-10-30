import { Routes } from "@angular/router";

import { Home } from "./home/home";
import { Error } from "./error/error";

export const routes: Routes = [
	{
		path: "",
		pathMatch: "full",
		component: Home
	},
	{
		path: "**",
		component: Error
	}
];
