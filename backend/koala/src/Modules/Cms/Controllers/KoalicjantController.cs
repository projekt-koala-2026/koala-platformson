using koala.src.Modules.Cms.Dtos;
using koala.src.Modules.Cms.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace koala.src.Modules.Cms.Controllers
{
    [ApiController]
    [Route("api/koala/cms/koalicjants")]
    public class KoalicjantController : ControllerBase
    {
        private readonly KoalicjantService _koalicjantService;

        public KoalicjantController(KoalicjantService koalicjantService)
        {
            _koalicjantService = koalicjantService;
        }

        [Authorize]
        [HttpPost]
        public async Task<IActionResult> AddKoalicjant([FromBody] UpsertKoalicjantRequestDto requestDto)
        {
            var responseData = await _koalicjantService.AddKoalicjantAsync(User, requestDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<KoalicjantDto>(true, DateTime.UtcNow, null, null, responseData));
        }

        [Authorize]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateKoalicjant([FromRoute] Guid id, [FromBody] UpsertKoalicjantRequestDto requestDto)
        {
            var responseData = await _koalicjantService.UpdateKoalicjantAsync(User, id, requestDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<KoalicjantDto>(true, DateTime.UtcNow, null, null, responseData));
        }

        [Authorize]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteKoalicjant([FromRoute] Guid id)
        {
            await _koalicjantService.DeleteKoalicjantAsync(User, id);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<object>(true, DateTime.UtcNow, null, null, null));
        }

        [AllowAnonymous]
        [HttpGet]
        public async Task<IActionResult> GetKoalicjants([FromQuery] PageQueryDto pageQueryDto)
        {
            (var responseData, var responsePagination) = await _koalicjantService.GetKoalicjantsAsync(User, pageQueryDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<List<KoalicjantDto>>(true, DateTime.UtcNow, null, responsePagination, responseData));
        }

        [AllowAnonymous]
        [HttpGet("{id}")]
        public async Task<IActionResult> GetKoalicjant([FromRoute] Guid id)
        {
            var response = await _koalicjantService.GetKoalicjantAsync(User, id);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<KoalicjantDto>(true, DateTime.UtcNow, null, null, response));
        }
    }
}
