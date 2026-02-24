package com.portlink.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class ContactReplyRequest {
    @NotBlank(message = "Reply subject is required")
    @Size(max = 180, message = "Reply subject must not exceed 180 characters")
    private String subject;

    @NotBlank(message = "Reply message is required")
    @Size(max = 4000, message = "Reply message must not exceed 4000 characters")
    private String message;
}
