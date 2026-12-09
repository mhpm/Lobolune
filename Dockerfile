# Imagen de producción de Lobolune: el panel (React) y la API (.NET) en un solo contenedor.
#   docker build -t lobolune .
#   docker run -p 8080:8080 --env-file prod.env lobolune

# 1. Panel: Vite lo compila en src/Lobolune.Api/wwwroot/panel.
FROM node:24-slim AS panel
WORKDIR /src/Lobolune.Panel
COPY src/Lobolune.Panel/package.json src/Lobolune.Panel/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY src/Lobolune.Panel/ ./
RUN npm run build

# 2. API: restaura primero (capa en caché mientras no cambien los .csproj) y publica.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/Lobolune.Core/Lobolune.Core.csproj src/Lobolune.Core/
COPY src/Lobolune.Infrastructure/Lobolune.Infrastructure.csproj src/Lobolune.Infrastructure/
COPY src/Lobolune.Api/Lobolune.Api.csproj src/Lobolune.Api/
RUN dotnet restore src/Lobolune.Api/Lobolune.Api.csproj
COPY src/ src/
# Con el panel ya en wwwroot, el target BuildPanel del .csproj no intenta correr npm.
COPY --from=panel /src/Lobolune.Api/wwwroot/panel src/Lobolune.Api/wwwroot/panel
RUN dotnet publish src/Lobolune.Api/Lobolune.Api.csproj -c Release -o /app --no-restore -p:UseAppHost=false

# 3. Runtime: solo ASP.NET, sin SDK ni Node.
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app ./
# El hosting termina el HTTPS en un proxy. Con esto la API toma la IP real del cliente
# (X-Forwarded-For) para los límites por IP y sabe que la petición original era https
# (X-Forwarded-Proto), así la cookie de sesión sale con Secure.
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_FORWARDEDHEADERS_ENABLED=true \
    DOTNET_RUNNING_IN_CONTAINER=true
EXPOSE 8080
USER $APP_UID
# Railway, Render y Fly indican el puerto en $PORT; sin él, 8080.
ENTRYPOINT ["sh", "-c", "ASPNETCORE_HTTP_PORTS=${PORT:-8080} exec dotnet Lobolune.Api.dll"]
