package com.portlink.backend.dto;

import lombok.Data;

@Data
public class ProfileUpdateRequest {
    private String fullName;
    private String email;
    private String phoneNumber;
    private String avatarBase64;
}
