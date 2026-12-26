export { auth as proxy } from "@/auth";

export const config = {
  // As rotas de API tratam da sua própria autenticação (sessão ou token pessoal) e respondem 401 em JSON.
  matcher: ["/dashboard/:path*", "/playground/:path*", "/activity/:path*", "/connect/:path*", "/settings/:path*"],
};
