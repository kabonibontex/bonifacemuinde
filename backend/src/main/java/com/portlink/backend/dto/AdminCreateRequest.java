package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminCreateRequest {
    private String adminPassword;
    private String username;
    private String fullName;
    private String email;
    private String phoneNumber;
    private String password;
    private Boolean active;
}
