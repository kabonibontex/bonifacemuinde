package com.portlink.backend.dto;

import lombok.Data;

@Data
public class AdminDriverUpdateRequest {
    private String adminPassword;
    private String username;
    private String name;
    private String phoneNumber;
    private String licenseNumber;
    private String email;
    private Boolean active;
}
