import { featuredProfessionals } from "@/app/lib/featured-professionals";

export async function GET() {
  try {
    return Response.json({ professionals: await featuredProfessionals() }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Classement de l’accueil indisponible", error);
    return Response.json({ error: "Le classement est momentanément indisponible." }, { status: 503 });
  }
}