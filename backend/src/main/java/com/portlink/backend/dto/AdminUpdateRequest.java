package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminUpdateRequest {
    private String adminPassword;
    private String fullName;
    private String email;
    private String phoneNumber;
    private Boolean active;
    private String password;
}
