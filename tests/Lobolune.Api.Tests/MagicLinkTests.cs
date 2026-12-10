using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Lobolune.Api.Tests;

[Collection("api")]
public class MagicLinkTests(LoboluneFactory factory)
{
    [Fact]
    public async Task MagicLink_ExistingMember_GetsSession()
    {
        var email = TestData.NewEmail();
        await TestData.CreateUserAsync(factory.Services, email);
        var client = factory.CreatePanelClient();
        (await client.PostAsJsonAsync("/auth/login-link", new { email })).EnsureSuccessStatusCode();
        var token = factory.Emails.LastTokenFor(email);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/auth/verify", new { token })).StatusCode);
        var me = await client.GetFromJsonAsync<JsonElement>("/auth/me");
        Assert.Equal(email, me.GetProperty("user").GetProperty("email").GetString());
    }
}

[CollectionDefinition("api")]
public class ApiCollection : ICollectionFixture<LoboluneFactory>;
