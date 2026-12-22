using koala.src.Modules.Cms.Dtos;
using koala.src.Modules.Cms.Services;
using koala.src.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace koala.src.Modules.Cms.Controllers
{
    [ApiController]
    [Route("api/koala/cms/posts")]
    public class PostController : ControllerBase
    {
        private readonly PostService _postService;

        public PostController(PostService postService)
        {
            _postService = postService;
        }

        [Authorize]
        [HttpPost]
        public async Task<IActionResult> CreatePost([FromBody] CreatePostRequestDto requestDto)
        {
            var responseData = await _postService.CreatePostAsync(User, requestDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<PostDto>(true, DateTime.UtcNow, null, null, responseData));
        }

        [Authorize]
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeletePost([FromRoute] Guid id)
        {
            await _postService.DeletePostAsync(User, id);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<object>(true, DateTime.UtcNow, null, null, null));
        }

        [Authorize]
        [HttpPut("{id}")]
        public async Task<IActionResult> CreatePost([FromRoute] Guid id, [FromBody] UpdatePostRequestDto requestDto)
        {
            var responseData = await _postService.UpdatePostAsync(User, id, requestDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<PostDto>(true, DateTime.UtcNow, null, null, responseData));
        }

        [AllowAnonymous]
        [HttpGet]
        public async Task<IActionResult> GetPosts([FromQuery] PageQueryDto pageQueryDto, [FromQuery] PostQueryDto postQueryDto)
        {
            (var responseData, var responsePagination) = await _postService.GetPostsAsync(User, pageQueryDto, postQueryDto);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<List<PostDto>>(true, DateTime.UtcNow, null, responsePagination, responseData));
        }

        [AllowAnonymous]
        [HttpGet("{id}")]
        public async Task<IActionResult> GetPosts([FromRoute] Guid id)
        {
            var response = await _postService.GetPostAsync(User, id);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<PostDto>(true, DateTime.UtcNow, null, null, response));
        }

        [AllowAnonymous]
        [HttpPut("{id}/pin")]
        public async Task<IActionResult> PinPost([FromRoute] Guid id)
        {
            var response = await _postService.PinPostAsync(User, id);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<PostDto>(true, DateTime.UtcNow, null, null, response));
        }

        [AllowAnonymous]
        [HttpPut("{id}/unpin")]
        public async Task<IActionResult> UnPinPost([FromRoute] Guid id)
        {
            await _postService.UnPinPostAsync(User, id);
            return StatusCode(StatusCodes.Status200OK, new ApiResponseWrapper<object>(true, DateTime.UtcNow, null, null, null));
        }
    }
}