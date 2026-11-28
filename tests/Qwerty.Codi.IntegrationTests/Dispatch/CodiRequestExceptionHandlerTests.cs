using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Qwerty.Codi.Api.Dispatch;
using Qwerty.Codi.Application.Dispatch;
using Xunit;

namespace Qwerty.Codi.IntegrationTests.Dispatch;

/// <summary>
/// Gestore delle eccezioni di §4.4: gli errori applicativi tipizzati diventano Problem Details
/// con codice stabile e stato di §10.7, il resto non viene intercettato. La risposta si compone
/// su un contesto HTTP reale, senza avviare un server.
/// </summary>
public sealed class CodiRequestExceptionHandlerTests
{
    [Theory]
    [Trait("Category", "Integration")]
    [InlineData(CodiErrorCodes.InvalidPayload, StatusCodes.Status400BadRequest)]
    [InlineData(CodiErrorCodes.AuthenticationRequired, StatusCodes.Status401Unauthorized)]
    [InlineData(CodiErrorCodes.PermissionDenied, StatusCodes.Status403Forbidden)]
    [InlineData(CodiErrorCodes.CommandNotFound, StatusCodes.Status404NotFound)]
    [InlineData(CodiErrorCodes.QueryNotFound, StatusCodes.Status404NotFound)]
    [InlineData(CodiErrorCodes.RowVersionMismatch, StatusCodes.Status412PreconditionFailed)]
    public async Task TryHandleAsync_ConCodiceApplicativo_RispondeConStatoCodiceECorrelazione(
        string code,
        int expectedStatus)
    {
        // Arrange
        await using var provider = BuildProvider();
        var httpContext = CreateHttpContext(provider);
        var handler = CreateHandler(provider);

        // Act
        var handled = await handler.TryHandleAsync(
            httpContext,
            new CodiRequestException(code, "messaggio di prova"),
            CancellationToken.None);

        // Assert
        Assert.True(handled);
        Assert.Equal(expectedStatus, httpContext.Response.StatusCode);

        var problem = await ReadProblemAsync(httpContext);
        Assert.Equal(code, problem.GetProperty("code").GetString());
        Assert.Equal(expectedStatus, problem.GetProperty("status").GetInt32());
        Assert.False(string.IsNullOrWhiteSpace(problem.GetProperty("traceId").GetString()));
    }

    [Fact]
    [Trait("Category", "Integration")]
    public async Task TryHandleAsync_ConEccezioneNonApplicativa_NonLaGestisce()
    {
        // Arrange
        await using var provider = BuildProvider();
        var httpContext = CreateHttpContext(provider);
        var handler = CreateHandler(provider);

        // Act
        var handled = await handler.TryHandleAsync(
            httpContext,
            new InvalidOperationException("guasto imprevisto"),
            CancellationToken.None);

        // Assert: non gestita significa che la risposta non è stata composta qui.
        Assert.False(handled);
    }

    [Theory]
    [Trait("Category", "Unit")]
    [InlineData(CodiErrorCodes.RowVersionMismatch, StatusCodes.Status412PreconditionFailed)]
    [InlineData(CodiErrorCodes.InvalidPayload, StatusCodes.Status400BadRequest)]
    [InlineData(CodiErrorCodes.InvalidName, StatusCodes.Status400BadRequest)]
    [InlineData(CodiErrorCodes.ValidationFailed, StatusCodes.Status400BadRequest)]
    [InlineData(CodiErrorCodes.EntityVersionRequired, StatusCodes.Status428PreconditionRequired)]
    [InlineData(CodiErrorCodes.ResourceNotFound, StatusCodes.Status404NotFound)]
    [InlineData(CodiErrorCodes.SchoolAlreadyExists, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.ClassroomAlreadyExists, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.SessionAlreadyOpen, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.SessionRevisionConflict, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.SessionStateConflict, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.AdmissionsClosed, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.IdempotencyKeyConflict, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.AntiforgeryRejected, StatusCodes.Status400BadRequest)]
    [InlineData(CodiErrorCodes.PayloadTooLarge, StatusCodes.Status413PayloadTooLarge)]
    [InlineData(CodiErrorCodes.StorageUnavailable, StatusCodes.Status503ServiceUnavailable)]
    [InlineData(CodiErrorCodes.AuthenticationRequired, StatusCodes.Status401Unauthorized)]
    [InlineData(CodiErrorCodes.CredentialsRejected, StatusCodes.Status401Unauthorized)]
    [InlineData(CodiErrorCodes.PermissionDenied, StatusCodes.Status403Forbidden)]
    [InlineData(CodiErrorCodes.CommandNotFound, StatusCodes.Status404NotFound)]
    [InlineData(CodiErrorCodes.QueryNotFound, StatusCodes.Status404NotFound)]
    [InlineData(CodiErrorCodes.BootstrapNotAllowed, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.AdminAccountAlreadyExists, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.AccountLocked, StatusCodes.Status429TooManyRequests)]
    [InlineData(CodiErrorCodes.InvalidJoinCode, StatusCodes.Status404NotFound)]
    [InlineData(CodiErrorCodes.TooManyJoinAttempts, StatusCodes.Status429TooManyRequests)]
    [InlineData(CodiErrorCodes.MessageThreadFull, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.LatestExerciseVersion, StatusCodes.Status409Conflict)]
    [InlineData(CodiErrorCodes.ExerciseVersionInUse, StatusCodes.Status409Conflict)]
    [InlineData("CodiceNonClassificato", StatusCodes.Status500InternalServerError)]
    public void CodiErrorStatus_MappaTuttiICodiciApplicativiConTitoloNonVuoto(string code, int expectedStatus)
    {
        Assert.Equal(expectedStatus, CodiErrorStatus.Resolve(code));
        Assert.False(string.IsNullOrWhiteSpace(CodiErrorStatus.Title(code)));
    }

    private static CodiRequestExceptionHandler CreateHandler(IServiceProvider provider) =>
        new(provider.GetRequiredService<ILogger<CodiRequestExceptionHandler>>());

    private static ServiceProvider BuildProvider()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddProblemDetails();
        services.ConfigureHttpJsonOptions(_ => { });

        return services.BuildServiceProvider();
    }

    private static DefaultHttpContext CreateHttpContext(IServiceProvider provider)
    {
        var httpContext = new DefaultHttpContext { RequestServices = provider };
        httpContext.Request.Path = "/api/v1/admin/execute/command/PrototypeEcho";
        httpContext.Response.Body = new MemoryStream();

        return httpContext;
    }

    private static async Task<JsonElement> ReadProblemAsync(HttpContext httpContext)
    {
        httpContext.Response.Body.Position = 0;

        using var document = await JsonDocument.ParseAsync(httpContext.Response.Body);
        return document.RootElement.Clone();
    }
}
