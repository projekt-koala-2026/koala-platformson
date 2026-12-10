namespace koala.src.Modules.Account.Dtos
{
    public record TeamStateDto
    (
        Guid Id,
        string Name,
        bool IsCensored
    );
}