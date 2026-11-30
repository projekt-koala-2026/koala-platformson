using koala.src.Modules.Cms.Dtos;
using koala.src.Modules.Cms.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace koala.src.Modules.Cms.Controllers
{
    [ApiController]
    [Route("api/koala/cms/public-files")]
    public class PublicFileController : ControllerBase
    {
        private readonly PublicFileService _publicFileService;

        public PublicFileController(PublicFileService publicFileService)
        {
            _publicFileService = publicFileService;
        }

        [Authorize]
        [HttpPost]
        public async Task<IActionResult> AddFile([FromForm] CreatePublicFileRequestDto createPublicFileRequestDto)
        {
            var responseData = await _publicFileService.AddFileAsync(User,createPublicFileRequestDto);
            return StatusCode(StatusCodes.Status201Created, new ApiResponseWrapper<PublicFileDto>(true, DateTime.UtcNow, null, null, responseData));
        }

        [Authorize]
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateFileMetadata([FromRoute] Guid id, [FromBody] UpdatePublicFileRequestDto requestDto)
        {
            var result = await _publicFileService.UpdateFileMetaDataAsync(User,id, requestDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<PublicFileDto>(true, DateTime.UtcNow, null, null, result));
        }

        [Authorize]
        [HttpPut("{id}/file")]
        public async Task<IActionResult> UpdateFile([FromRoute] Guid id, [FromForm] CreatePublicFileRequestDto requestDto)
        {
            var result = await _publicFileService.UpdateFileAsync(User,id, requestDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<PublicFileDto>(true, DateTime.UtcNow, null, null, result));
        }

        [Authorize]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteFile([FromRoute] Guid id)
        {
            await _publicFileService.DeleteFileAsync(User,id);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<object>(true, DateTime.UtcNow, null, null, null));
        }

        [Authorize]
        [HttpGet]
        public async Task<IActionResult> GetFiles([FromQuery] PageQueryDto pageQueryDto, [FromQuery] PublicFileQueryDto publicFileQueryDto)
        {
            (var responseData , var responsePagination) = await _publicFileService.GetFilesAsync(User, pageQueryDto, publicFileQueryDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<List<PublicFileDto>>(true, DateTime.UtcNow, null, responsePagination, responseData));
        }

        // [HttpPut("{id}")]
        // public async Task<IActionResult> UpdateFile([FromRoute] Guid id)
        // {
        //     //await _publicFileService.AddFile();
        //     return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<object>(true, DateTime.UtcNow, null, null, null));
        // }
    }
}
